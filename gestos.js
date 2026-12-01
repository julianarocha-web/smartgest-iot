const dedos = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20]
];

function distancia(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function rectitud(base, medio, punta) {
  return distancia(base, punta) / (distancia(base, medio) + distancia(medio, punta));
}

// Las distancias 3D permiten evaluar la flexión sin depender de la orientación.
export function contarDedos(puntos) {
  if (puntos?.length !== 21) return null;
  const anchoPalma = distancia(puntos[5], puntos[17]);
  if (!(anchoPalma > 0)) return null;

  let total = 0;
  for (const [base, nudillo, articulacion, punta] of dedos) {
    const extension = rectitud(puntos[base], puntos[nudillo], puntos[punta]);
    const falange = rectitud(puntos[nudillo], puntos[articulacion], puntos[punta]);
    if (extension >= 0.95 && falange >= 0.95) total += 1;
    else if (!(extension < 0.87 || falange < 0.87)) return null;
  }

  const aperturaPulgar = distancia(puntos[4], puntos[5]) / anchoPalma;
  const extensionPulgar = rectitud(puntos[2], puntos[3], puntos[4]);
  if (aperturaPulgar >= 0.8 && extensionPulgar >= 0.94) total += 1;
  else if (!(aperturaPulgar < 0.65 || extensionPulgar < 0.86)) return null;
  return total;
}

export function crearEstabilizador() {
  let candidato;
  let aplicado;
  let inicio;
  let ultimo;
  return (gesto, ahora) => {
    if (gesto !== candidato || ahora - ultimo > 300) {
      candidato = gesto;
      inicio = ahora;
    }
    ultimo = ahora;
    if (gesto === null || gesto === aplicado || ahora - inicio < 800) return false;
    aplicado = gesto;
    return true;
  };
}
