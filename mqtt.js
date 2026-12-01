const base = 'curso/comision/juliana_rocha_smartgest';
const solicitudes = `${base}/solicitudes`;
const eventos = `${base}/eventos`;
export const leds = [1, 2, 3];

export function conectarMqtt(mqtt, { conexion, recibirEstado }) {
  const cliente = mqtt.connect('wss://broker.hivemq.com:8884/mqtt', {
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 3000,
    queueQoSZero: false,
    resubscribe: false
  });
  let disponible = false;
  let reintento;

  function informar(estado, mensaje) {
    disponible = estado === 'conectado';
    conexion(estado, mensaje);
  }

  function suscribir() {
    cliente.subscribe(eventos, { qos: 0 }, (error, permisos) => {
      if (!cliente.connected) return;
      if (error || permisos?.[0]?.qos !== 0) {
        informar('error', 'Error al suscribirse a Wokwi. Reintentando…');
        reintento = setTimeout(suscribir, 3000);
        return;
      }
      informar('conectado', 'Conectado a HiveMQ');
    });
  }

  cliente.on('connect', () => {
    informar('esperando', 'Suscribiendo a eventos de Wokwi…');
    suscribir();
  });
  cliente.on('reconnect', () => informar('esperando', 'Reconectando a HiveMQ…'));
  cliente.on('close', () => {
    clearTimeout(reintento);
    informar('error', 'Sin conexión con HiveMQ');
  });
  cliente.on('error', error => {
    if (!disponible) informar('error', `Error MQTT: ${error.message}`);
  });
  cliente.on('message', (topico, contenido, paquete) => {
    if (topico !== eventos) return;
    let evento;
    try {
      evento = JSON.parse(contenido.toString());
    } catch {
      return;
    }
    if (evento?.alumno !== 'juliana_rocha_smartgest' ||
        evento.accion !== 'estado_led' || evento.origen !== 'wokwi' ||
        !leds.includes(evento.led) || typeof evento.estado !== 'boolean') return;

    recibirEstado(evento.led, evento.estado, paquete.retain);
  });

  return {
    solicitarEstado(led, estado, enviado) {
      if (!disponible || !cliente.connected) {
        enviado(new Error('Sin conexión con HiveMQ'));
        return;
      }
      const solicitud = JSON.stringify({ accion: 'set_led', led, estado });
      cliente.publish(solicitudes, solicitud, { qos: 0, retain: false }, enviado);
    }
  };
}
