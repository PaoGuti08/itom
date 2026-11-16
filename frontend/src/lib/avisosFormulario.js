// Cambia el globo del navegador ("Completa este campo" con el ícono naranja) por un aviso de ITOM:
// el campo queda con borde rojo y debajo sale un texto corto. Sirve para todos los formularios.

function mensaje(campo) {
  const v = campo.validity;
  if (v.valueMissing) return campo.type === "checkbox" ? "Marca esta casilla" : campo.tagName === "SELECT" ? "Elige una opción" : "Completa este campo";
  if (v.typeMismatch && campo.type === "email") return "Escribe un correo válido";
  if (v.tooShort) return `Mínimo ${campo.minLength} caracteres`;
  if (v.rangeUnderflow) return `Mínimo ${campo.min}`;
  if (v.rangeOverflow) return `Máximo ${campo.max}`;
  if (v.patternMismatch) return campo.title || "Revisa el formato";
  return campo.validationMessage;
}

// El texto va en el <label> que envuelve al campo; si no hay, en el title del campo
const etiqueta = (campo) => campo.closest("label");

function marcar(campo) {
  campo.classList.add("invalido");
  const e = etiqueta(campo);
  if (e) e.dataset.aviso = mensaje(campo);
  else campo.title = mensaje(campo);
}

function limpiar(campo) {
  if (!campo.classList?.contains("invalido") || !campo.checkValidity?.()) return;
  campo.classList.remove("invalido");
  const e = etiqueta(campo);
  if (e) delete e.dataset.aviso;
}

let primero = null;
document.addEventListener("invalid", (ev) => {
  ev.preventDefault(); // sin globo del navegador
  marcar(ev.target);
  // Lleva el cursor solo al primer campo con error
  if (!primero) {
    primero = ev.target;
    primero.focus();
    setTimeout(() => { primero = null; }, 0);
  }
}, true);

document.addEventListener("input", (ev) => limpiar(ev.target), true);
document.addEventListener("change", (ev) => limpiar(ev.target), true);