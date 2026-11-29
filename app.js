'use strict';

const VERSION = '0.2';   // sube con cada cambio para comprobar que el iPhone se ha actualizado
const $ = id => document.getElementById(id);

$('version').textContent = VERSION;

// ---- ¿Abierta desde el icono o desde Safari? ----
const desdeIcono = window.navigator.standalone === true ||
                   matchMedia('(display-mode: standalone)').matches;
$('avisoSafari').hidden = desdeIcono;

// ---- Navegación entre pantallas ----
document.querySelectorAll('.pestanas button').forEach(boton => {
  boton.addEventListener('click', () => {
    const destino = boton.dataset.pantalla;
    document.querySelectorAll('.pantalla').forEach(p => p.hidden = p.id !== destino);
    document.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activa', b === boton));
    window.scrollTo(0, 0);
  });
});

// ---- Funcionamiento sin conexión ----
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Sin modo offline:', err));
}

// ---- Pedir al navegador que no borre los datos ----
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
