# SmartGest | Control de iluminación IoT

SmartGest es un sistema de control de iluminación desarrollado para el Trabajo Práctico Final Integrador de IoT. Permite operar tres LEDs de una ESP32 simulada desde los pulsadores de Wokwi, los botones de una página web o gestos de la mano. El panel muestra los estados informados por la simulación. Para las solicitudes web, n8n aplica las reglas de habilitación definidas en Google Sheets.

- [Panel web en GitHub Pages](https://julianarocha-web.github.io/smartgest-iot/)
- [Simulación de la ESP32 en Wokwi](https://wokwi.com/projects/482244249723139073)
- [Repositorio en GitHub](https://github.com/julianarocha-web/smartgest-iot)

## Objetivos

- Integrar un dispositivo simulado, una interfaz web y una automatización remota mediante MQTT y mensajes JSON.
- Controlar tres luces por pulsadores y desde la web, con la cámara como entrada opcional.
- Aplicar una regla de habilitación al encendido remoto y mantener disponible el apagado.
- Mostrar el estado reportado por el dispositivo y guardar un historial de sus eventos.

## Tecnologías

| Tecnología | Uso en SmartGest |
| --- | --- |
| ESP32 y Wokwi | Ejecutan y simulan el dispositivo que lee los pulsadores y controla los LEDs. |
| PubSubClient y ArduinoJson | Bibliotecas del firmware para la comunicación MQTT y el manejo de mensajes JSON, respectivamente. |
| MQTT y HiveMQ | MQTT organiza los mensajes por tópicos. El broker público de HiveMQ los distribuye entre la web, n8n y el simulador. |
| n8n Cloud | Ejecuta los workflows de solicitudes web y registro de eventos. |
| Google Sheets | Guarda la habilitación de cada luz y el historial de eventos. |
| HTML, CSS y JavaScript | Definen la interfaz, la presentación y el comportamiento del panel. |
| MQTT.js | Conecta el navegador a HiveMQ por WebSocket seguro. |
| MediaPipe Hand Landmarker | Identifica puntos de la mano en el navegador. El código de SmartGest usa esos puntos para contar dedos y aplicar gestos estables. |
| GitHub Pages | Publica los archivos estáticos del panel. |

## Arquitectura

```mermaid
flowchart LR
    Usuario["Usuario"] -->|Botones o gestos| Web["Panel web en GitHub Pages"]
    Usuario -->|Pulsadores virtuales| ESP["ESP32 y tres LEDs en Wokwi"]
    Web -->|solicitudes| MQTT["Broker HiveMQ"]
    MQTT -->|solicitudes| Solicitudes["n8n · Solicitudes web"]
    Solicitudes -->|Consulta de habilitación| Config["Google Sheets · Config_Base"]
    Solicitudes -->|comandos autorizados| MQTT
    MQTT -->|comandos| ESP
    ESP -->|eventos| MQTT
    MQTT -->|eventos| Web
    MQTT -->|eventos| Registro["n8n · Registro de eventos"]
    Registro -->|Agrega filas| Historial["Google Sheets · Historial_Logs"]
```

## Flujo de comunicación

1. El navegador se conecta al broker en `wss://broker.hivemq.com:8884/mqtt` y se suscribe a `eventos`. Una vez establecida la suscripción, habilita los controles.
2. Un botón web o un gesto de encendido o apagado publica una solicitud JSON en `solicitudes`. El panel indica que la operación está pendiente y conserva el estado informado previamente.
3. HiveMQ entrega la solicitud al workflow de n8n. La regla de `Config_Base` permite encender una luz habilitada y apagar una luz aunque esté deshabilitada.
4. Cuando corresponde ejecutar la acción, n8n publica un comando en `comandos`. La ESP32 recibe la orden, aplica el estado y publica el resultado en `eventos`. Una acción con un pulsador virtual se origina en la ESP32 y también se informa por `eventos`.
5. El panel valida el JSON recibido y actualiza la tarjeta de la luz. Un evento nuevo que coincide con la luz y el estado solicitados resuelve la espera. Un mensaje MQTT retenido se muestra como **Último estado** y la solicitud sigue pendiente. Si transcurren 15 segundos sin confirmación, el panel muestra un aviso.
6. En paralelo, el workflow de registro recibe los eventos y agrega filas a `Historial_Logs`.

## Circuito electrónico virtual

El montaje consta de una ESP32, tres LEDs de salida y tres pulsadores de entrada. Cada pulsador permite accionar su luz desde el simulador. La correspondencia que usa el panel para identificar las luces es la siguiente.

| ID MQTT | LED | Control local |
| --- | --- | --- |
| 1 | Rojo | Pulsador de la luz roja |
| 2 | Amarillo | Pulsador de la luz amarilla |
| 3 | Verde | Pulsador de la luz verde |

Para documentar el cableado exacto se necesita el `diagram.json` de Wokwi o una captura legible del circuito que permita identificar los GPIO y los componentes asociados.

## Tópicos MQTT y mensajes JSON

| Tópico | Publica | Recibe | Propósito |
| --- | --- | --- | --- |
| `curso/comision/juliana_rocha_smartgest/solicitudes` | Panel web | n8n | Pedir un cambio de estado. |
| `curso/comision/juliana_rocha_smartgest/comandos` | n8n | ESP32 | Enviar una orden autorizada. |
| `curso/comision/juliana_rocha_smartgest/eventos` | ESP32 | Panel web y n8n | Comunicar el estado de una luz y alimentar el historial. |

Ejemplo de solicitud web para encender la luz roja. Para apagarla, el panel envía `false` como valor de `estado`.

```json
{
  "accion": "set_led",
  "led": 1,
  "estado": true
}
```

Ejemplo de evento válido para el panel. El identificador de luz es numérico y `estado` es booleano.

```json
{
  "alumno": "juliana_rocha_smartgest",
  "accion": "estado_led",
  "origen": "wokwi",
  "led": 1,
  "estado": true
}
```

El ejemplo de `eventos` incluye los campos que comprueba el navegador. El esquema exacto de `comandos` queda pendiente de confirmar con el firmware o con la exportación del workflow **SmartGest - Solicitudes web**.

## Workflows de n8n y hojas de Google Sheets

### SmartGest - Solicitudes web

Recibe solicitudes MQTT del panel, tanto de los botones como de los gestos. Consulta la configuración de la luz para decidir si puede autorizar el encendido. Si la luz está deshabilitada, bloquea el encendido y permite el apagado. Las órdenes autorizadas se publican en `comandos` para que las ejecute la ESP32.

### SmartGest - Registro de eventos

Recibe los eventos publicados por la ESP32 y los registra automáticamente en `Historial_Logs`. Este flujo conserva el historial de los estados informados por el dispositivo, incluidas las acciones originadas en el simulador.

| Hoja | Función |
| --- | --- |
| `Config_Base` | Configuración operativa que indica qué luces están habilitadas para encendido remoto. |
| `Historial_Logs` | Historial de eventos de la ESP32 almacenado por el workflow de registro. |

Para reproducir la configuración de n8n y las hojas en otra cuenta se necesitan los nombres de las columnas, los valores admitidos para la habilitación y el mapeo que usa cada workflow.

## Cómo usar el panel

1. Iniciá la simulación en Wokwi y mantenela en ejecución. Para el control remoto y el registro deben estar publicados los dos workflows de n8n.
2. Abrí el panel web y esperá a que indique **Conectado a HiveMQ**.
3. Elegí **Encender** o **Apagar** en la tarjeta de la luz. Observá el LED en Wokwi y el estado que aparece en el panel.
4. Para usar gestos, elegí **Activar cámara** y concedé el permiso del navegador. Mostrá una sola mano y sostené cada gesto durante al menos **800 ms**. Primero seleccioná una luz y luego ejecutá la acción. Para repetir el mismo gesto, cambiá de gesto o retirá la mano brevemente y volvé a mostrarlo.
5. Usá **Desactivar cámara** para finalizar el control gestual. Los botones del panel siguen disponibles si hay conexión MQTT.

| Gesto | Acción |
| --- | --- |
| 1 dedo extendido | Seleccionar la luz roja. |
| 2 dedos extendidos | Seleccionar la luz amarilla. |
| 3 dedos extendidos | Seleccionar la luz verde. |
| Mano abierta, 5 dedos extendidos | Solicitar el encendido de la luz seleccionada. |
| Puño cerrado | Solicitar el apagado de la luz seleccionada. |
| 4 dedos extendidos | Sin acción de control. |

## Cómo ejecutar el proyecto

### Demostración con los servicios publicados

Iniciá el proyecto de Wokwi, comprobá en n8n Cloud que ambos workflows estén publicados y verificá que la conexión a Google Sheets tenga acceso de lectura a `Config_Base` y escritura a `Historial_Logs`. Abrí el panel de GitHub Pages. Los enlaces a la simulación y al panel están al comienzo de este documento.

### Panel en un entorno local

Con Git y Python 3 instalados, ejecutá los siguientes comandos para servir la interfaz estática.

```sh
git clone https://github.com/julianarocha-web/smartgest-iot.git
cd smartgest-iot
python -m http.server 8000 --bind 127.0.0.1
```

Abrí `http://localhost:8000`. El panel local utiliza el mismo broker y los mismos tópicos que el publicado. Para probar el recorrido completo, mantené disponibles la simulación y las automatizaciones.

## Verificación funcional

Estos pasos describen cómo comprobar el sistema y qué resultado esperar durante la demostración.

| Comprobación | Acción | Resultado esperado |
| --- | --- | --- |
| Pulsadores virtuales | Accioná cada pulsador en Wokwi. | El LED correspondiente cambia y el panel refleja el evento. |
| Botones web | Encendé y apagá cada luz habilitada. | El LED cambia en Wokwi y el panel actualiza el estado al recibir el evento. |
| Gestos | Seleccioná una luz con uno, dos o tres dedos. Mostrá la mano abierta y luego el puño, esperando la confirmación de cada acción. | La interfaz indica la luz seleccionada y la simulación aplica las dos acciones. |
| Encendido bloqueado | Con una luz apagada y deshabilitada en `Config_Base`, solicitá su encendido desde la web. | El LED permanece apagado. Si no llega un evento nuevo con el estado pedido, el panel muestra el aviso de espera agotada. |
| Apagado permitido | Con una luz encendida, deshabilitala en `Config_Base` y solicitá su apagado desde la web. | El LED se apaga y el panel recibe el estado correspondiente. |
| Registro | Revisá `Historial_Logs` después de accionar un pulsador y de completar una operación web autorizada. | Se agregan filas correspondientes a los eventos de estado de la ESP32. |

Tras comprobar las reglas de habilitación, restaurá el valor original en `Config_Base`.

## Limitaciones y dependencias

- La conexión del panel a HiveMQ indica que se pudo establecer la suscripción MQTT. La ejecución de Wokwi y la disponibilidad de los workflows se comprueban mediante el recorrido completo.
- El navegador publica solicitudes con MQTT QoS 0. La entrega puede perderse si hay interrupciones y el aviso de 15 segundos solo indica que el panel siguió sin recibir un evento coincidente. El código web comprueba el ID de la luz y el estado para dar por terminada la espera.
- HiveMQ es un broker público y los tópicos son compartidos con quienes los conozcan. Usá únicamente datos de demostración en los mensajes.
- El registro y el control remoto desde la web dependen de los workflows publicados en n8n Cloud y de los permisos de Google Sheets. Los LEDs y pulsadores pertenecen a una simulación.
- Los gestos requieren un navegador compatible, cámara, permiso de acceso y un contexto seguro como HTTPS o localhost. MQTT.js y los recursos de MediaPipe se descargan de servicios externos. El video se procesa en el navegador, sin grabación ni envío de imágenes por parte del panel.

## Autoría y contexto académico

**Juliana Rocha** · Trabajo Práctico Final Integrador de IoT.

## Datos pendientes de corroboración

- Archivos de Wokwi (`sketch.ino`, `diagram.json` y lista de bibliotecas) para corroborar el cableado, los GPIO y el formato del comando MQTT.
- Exportaciones de los dos workflows de n8n sin credenciales ni datos privados, o capturas equivalentes, para documentar los nodos, sus condiciones y los mapeos.
- Encabezados y un ejemplo anonimizado de `Config_Base` e `Historial_Logs` para precisar la estructura de las hojas.
- Institución, nombre oficial de la materia o curso, comisión y período lectivo, si la carátula de la entrega requiere esos datos.
