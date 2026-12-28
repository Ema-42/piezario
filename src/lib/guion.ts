export const CLAVE = "piezario:v1";
export const REDUCIDO = "(prefers-reduced-motion: reduce)";

/** Corre antes de pintar la página, para que no parpadeen ni el color ni las animaciones. */
export const GUION_CALMADO = `try{var a=JSON.parse(localStorage.getItem("${CLAVE}")||"{}").ajustes||{},m=a.movimiento;var h=document.documentElement;if(a.color)h.dataset.color=a.color;if(a.oscuro)h.dataset.tema='oscuro';if(a.color==='libre'){var t=a.oscuro?a.libre.noche:a.libre.tonos;for(var k in t)h.style.setProperty('--'+k,t[k])}if(m===undefined)m=!matchMedia("${REDUCIDO}").matches;document.documentElement.toggleAttribute("data-calmado",!m)}catch(e){}`;
