// Consulta la base de datos para que Supabase no la pause por falta de uso (el plan gratuito la pausa tras una semana).
// Usa solo la dirección y la clave pública de js/config.js, y pregunta por un código que no existe:
// la base hace la búsqueda y responde «nada». No lee ni guarda datos de nadie.
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../js/config.js', import.meta.url), 'utf8'), ctx);
const { url, clave } = ctx.window.SALAS_CONFIG;
const CONSULTAS = 5, INTENTOS = 4, espera = ms => new Promise(r => setTimeout(r, ms));

async function consultar() {
  const r = await fetch(url + '/rest/v1/rpc/vista_ayudante', {
    method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_codigo: 'ACTIVA-0000' }),
    signal: AbortSignal.timeout(20000)
  });
  const texto = await r.text();
  if (!r.ok || texto.trim() !== 'null') throw new Error('respuesta ' + r.status);
}

for (let i = 1; i <= CONSULTAS; i++) {
  for (let k = 1; ; k++) {
    try { await consultar(); break; } catch (e) {
      console.log(`Consulta ${i}, intento ${k}: ${e.message}`);
      if (k === INTENTOS) {
        // Termina con error: GitHub avisa por correo a quien configuró la tarea.
        console.error('La base de datos no responde. Revisa en supabase.com si está en pausa: se reactiva con «Restore project» y no se pierde nada.');
        process.exit(1);
      }
      await espera(15000 * k);
    }
  }
  await espera(1000);
}
console.log(`La base de datos respondió ${CONSULTAS} consultas.`);
