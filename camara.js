import { contarDedos, crearEstabilizador } from './gestos.js';

const vision = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const modelo = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const luces = { 1: 'Roja', 2: 'Amarilla', 3: 'Verde' };
const gestos = ['Puño cerrado', '1 dedo', '2 dedos', '3 dedos', '4 dedos', 'Mano abierta'];

function errorDeCamara(error) {
  switch (error.name) {
    case 'NotAllowedError': return 'Permiso de cámara denegado. Habilitalo en el navegador y volvé a intentar.';
    case 'NotFoundError': return 'No se encontró una cámara.';
    case 'NotReadableError': return 'No se pudo acceder a la cámara. Revisá si está en uso.';
    default: return 'No se pudo iniciar el video de la cámara.';
  }
}

export function iniciarControlPorGestos(solicitarEstado) {
  const activar = document.getElementById('activar-camara');
  const desactivar = document.getElementById('desactivar-camara');
  const video = document.getElementById('video-camara');
  const canvas = document.getElementById('puntos-camara');
  const vistaVacia = document.getElementById('camara-vacia');
  const estado = document.getElementById('estado-camara');
  const gesto = document.getElementById('gesto-camara');
  const luz = document.getElementById('luz-camara');
  const contexto = canvas.getContext('2d');
  let sesion;

  function informar(mensaje, error = false) {
    estado.textContent = mensaje;
    estado.dataset.error = String(error);
  }

  function detener(mensaje = 'Cámara desactivada.', error = false) {
    if (!sesion) return;
    const actual = sesion;
    sesion = undefined;
    cancelAnimationFrame(actual.cuadro);
    actual.flujo?.getTracks().forEach(pista => pista.stop());
    video.pause();
    video.srcObject = null;
    actual.dibujo?.close();
    actual.detector?.close();
    contexto.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = video.hidden = true;
    vistaVacia.hidden = false;
    vistaVacia.parentElement.style.removeProperty('aspect-ratio');
    activar.disabled = false;
    desactivar.disabled = true;
    gesto.textContent = '—';
    luz.textContent = 'Ninguna';
    informar(mensaje, error);
  }

  function procesar(actual, ahora) {
    if (sesion !== actual) return;
    try {
      if (video.readyState >= 2 && video.currentTime !== actual.ultimoVideo) {
        actual.ultimoVideo = video.currentTime;
        const resultado = actual.detector.detectForVideo(video, ahora);
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          vistaVacia.parentElement.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
        }
        contexto.clearRect(0, 0, canvas.width, canvas.height);
        for (const mano of resultado.landmarks) {
          actual.dibujo.drawConnectors(mano, actual.conexiones, { color: '#d6f9e6', lineWidth: 3 });
          actual.dibujo.drawLandmarks(mano, { color: '#f7deff', fillColor: '#65448f', radius: 4 });
        }

        const manos = resultado.landmarks.length;
        // Una ausencia estable permite repetir el gesto cuando se vuelve a mostrar la mano.
        const dedos = manos === 0 ? -1 : manos === 1 ? contarDedos(resultado.worldLandmarks[0]) : null;
        const texto = manos > 1 ? 'Mostrá una sola mano' :
          dedos === -1 ? 'Sin mano detectada' : gestos[dedos] ?? 'Gesto indefinido';
        if (gesto.textContent !== texto) gesto.textContent = texto;

        if (actual.estabilizar(dedos, ahora)) {
          if (Object.hasOwn(luces, dedos)) {
            actual.led = dedos;
            luz.textContent = luces[dedos];
            informar('Luz seleccionada. Mostrá la mano abierta o un puño.');
          } else if (dedos === 0 || dedos === 5) {
            if (actual.led === undefined) informar('Elegí una luz con 1, 2 o 3 dedos.');
            else if (solicitarEstado(actual.led, dedos === 5)) informar('Solicitud registrada en el panel de luces.');
            else informar('Luz ocupada o MQTT sin conexión. Cambiá de gesto para volver a intentar.', true);
          }
        }
      }
      actual.cuadro = requestAnimationFrame(ahora => procesar(actual, ahora));
    } catch (error) {
      console.error(error);
      detener('Falló el reconocimiento de MediaPipe.', true);
    }
  }

  async function arrancar() {
    if (sesion) return;
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      informar('Abrí SmartGest por HTTPS o desde localhost para usar la cámara.', true);
      return;
    }
    if (!contexto) {
      informar('El navegador no pudo preparar la vista de la cámara.', true);
      return;
    }

    const actual = { ultimoVideo: -1, estabilizar: crearEstabilizador() };
    sesion = actual;
    activar.disabled = true;
    desactivar.disabled = false;
    informar('Esperando permiso de cámara…');
    let cargandoModelo = false;
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
      });
      if (sesion !== actual) {
        flujo.getTracks().forEach(pista => pista.stop());
        return;
      }
      actual.flujo = flujo;
      for (const pista of flujo.getVideoTracks()) {
        pista.addEventListener('ended', () => {
          if (sesion === actual) detener('Se interrumpió el acceso a la cámara.', true);
        }, { once: true });
      }
      video.srcObject = flujo;
      await video.play();
      if (sesion !== actual) return;
      video.hidden = false;
      vistaVacia.hidden = true;
      vistaVacia.parentElement.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;

      cargandoModelo = true;
      informar('Cargando MediaPipe…');
      const { FilesetResolver, HandLandmarker, DrawingUtils } = await import(`${vision}/vision_bundle.mjs`);
      if (sesion !== actual) return;
      const archivos = await FilesetResolver.forVisionTasks(`${vision}/wasm`);
      if (sesion !== actual) return;
      const detector = await HandLandmarker.createFromOptions(archivos, {
        baseOptions: { modelAssetPath: modelo, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2
      });
      if (sesion !== actual) {
        detector.close();
        return;
      }
      actual.detector = detector;
      actual.dibujo = new DrawingUtils(contexto);
      actual.conexiones = HandLandmarker.HAND_CONNECTIONS;
      canvas.hidden = false;
      informar('Cámara activa. Mostrá una mano.');
      actual.cuadro = requestAnimationFrame(ahora => procesar(actual, ahora));
    } catch (error) {
      if (sesion !== actual) return;
      console.error(error);
      detener(cargandoModelo ? 'No se pudo cargar MediaPipe. Revisá Internet y volvé a intentar.' : errorDeCamara(error), true);
    }
  }

  activar.addEventListener('click', arrancar);
  desactivar.addEventListener('click', () => detener());
  window.addEventListener('pagehide', () => detener());
}
