import { notifyToast } from "./toastEvents.js";

function validationMessage(field) {
  const label = field.labels?.[0]?.textContent?.trim()
    || field.previousElementSibling?.textContent?.trim()
    || field.getAttribute("aria-label")
    || field.name
    || "This field";

  if (field.validity.valueMissing) return `${label} is required.`;
  if (field.validity.typeMismatch) return `Enter a valid ${label.toLowerCase()}.`;
  if (field.validity.patternMismatch) {
    return field.title || `Enter a valid ${label.toLowerCase()}.`;
  }
  if (field.validity.tooShort) return `${label} must be at least ${field.minLength} characters.`;
  if (field.validity.rangeUnderflow) return `${label} must be at least ${field.min}.`;
  if (field.validity.rangeOverflow) return `${label} must be no more than ${field.max}.`;
  return field.validationMessage || `${label} is invalid.`;
}

export function validateForm(event, setError) {
  const invalidField = Array.from(event.currentTarget.elements)
    .find((field) => field.willValidate && !field.validity.valid);
  if (!invalidField) return true;

  const message = validationMessage(invalidField);
  setError(message);
  notifyToast(message, "error");
  invalidField.focus();
  return false;
}
