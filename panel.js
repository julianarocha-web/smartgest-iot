import { conectarMqtt, leds } from './mqtt.js';
import { iniciarControlPorGestos } from './camara.js';

const textoConexion = document.getElementById('texto-conexion');
const puntoConexion = document.getElementById('punto-conexion');
const actividad = document.getElementById('actividad');
const tiempoDeEspera = 15000;
const luces = new Map(leds.map(led => {
  const etiqueta = document.getElementById(`estado-${led}`);
  return [led, {
    etiqueta,
    tarjeta: etiqueta.closest('.tarjeta'),
    aviso: document.getElementById(`solicitud-${led}`),
    botones: document.querySelectorAll(`button[data-led="${led}"]`),
    confirmado: null,
    actualizado: false,
    pendiente: null
  }];
}));

let disponible = false;
let mqtt;

function actualizarLuz(luz) {
  if (luz.confirmado !== null) {
    const estado = luz.confirmado ? 'encendida' : 'apagada';
    luz.etiqueta.textContent = luz.actualizado ? `Confirmada: ${estado}` : `Último estado: ${estado}`;
    luz.tarjeta.dataset.estado = estado;
  }
  for (const boton of luz.botones) {
    boton.disabled = !disponible || luz.pendiente !== null;
  }
}

function aviso(luz, mensaje, tipo = '') {
  luz.aviso.textContent = mensaje;
  luz.aviso.dataset.tipo = tipo;
}

function terminarSolicitud(luz, mensaje, tipo) {
  clearTimeout(luz.pendiente.temporizador);
  luz.pendiente = null;
  aviso(luz, mensaje, tipo);
  actualizarLuz(luz);
}

function conexion(estado, mensaje) {
  disponible = estado === 'conectado';
  textoConexion.textContent = mensaje;
  puntoConexion.className = `punto ${estado}`;
  if (disponible) actividad.textContent = 'Listo para recibir eventos de Wokwi.';
  for (const luz of luces.values()) {
    if (!disponible) {
      luz.actualizado = false;
      if (luz.pendiente) {
        terminarSolicitud(luz, 'Se perdió la conexión antes de confirmar.', 'error');
        continue;
      }
    }
    actualizarLuz(luz);
  }
}

function recibirEstado(led, estado, retenido) {
  const luz = luces.get(led);
  luz.confirmado = estado;
  luz.actualizado = !retenido;
  if (!retenido && luz.pendiente?.estado === estado) terminarSolicitud(luz, '');
  actualizarLuz(luz);
  const hora = new Date().toLocaleTimeString('es-AR');
  actividad.textContent = `${hora} · Luz ${led} ${estado ? 'encendida' : 'apagada'} en Wokwi${retenido ? ' (evento retenido)' : ''}.`;
}

function solicitarEstado(led, estado) {
  const luz = luces.get(led);
  if (!disponible || !luz || luz.pendiente || typeof estado !== 'boolean') return false;

  const pendiente = {
    estado,
    temporizador: setTimeout(() => {
      terminarSolicitud(luz, 'Wokwi no confirmó en 15 segundos.', 'error');
    }, tiempoDeEspera)
  };
  luz.pendiente = pendiente;
  aviso(luz, `Pendiente: ${estado ? 'encender' : 'apagar'}. Esperando a Wokwi…`);
  actualizarLuz(luz);

  mqtt.solicitarEstado(led, estado, error => {
    if (error && luz.pendiente === pendiente) {
      terminarSolicitud(luz, 'No se pudo enviar la solicitud.', 'error');
    }
  });
  return true;
}

for (const [led, luz] of luces) {
  for (const boton of luz.botones) {
    boton.addEventListener('click', () => solicitarEstado(led, boton.dataset.estado === 'true'));
  }
}

if (typeof globalThis.mqtt?.connect === 'function') {
  mqtt = conectarMqtt(globalThis.mqtt, { conexion, recibirEstado });
} else {
  conexion('error', 'No se pudo cargar MQTT.js');
  actividad.textContent = 'Revisá tu conexión a Internet y recargá la página.';
}

iniciarControlPorGestos(solicitarEstado);
