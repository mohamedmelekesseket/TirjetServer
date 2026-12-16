export const CONTACT_SUBJECTS = [
  "Order issue",
  "Damaged or incorrect product",
  "Product question",
  "Artisan partnership",
  "Other",
];

export function validateContactSubmission(payload) {
  const fullName = typeof payload?.fullName === "string" ? payload.fullName.trim() : "";
  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  const phone = typeof payload?.phone === "string" ? payload.phone.trim() : "";
  const subject = typeof payload?.subject === "string" ? payload.subject.trim() : "";
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";

  if (fullName.length < 2 || fullName.length > 100) {
    return { error: "Please enter your name (2 to 100 characters)." };
  }
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return { error: "Please enter a valid email address." };
  }
  if (
    phone.length > 32 ||
    (phone && (
      phone.replace(/\D/g, "").length < 6 ||
      phone.replace(/\D/g, "").length > 15 ||
      !/^\+?[\d\s().-]+$/.test(phone)
    ))
  ) {
    return { error: "Please enter a valid phone number or leave it blank." };
  }
  if (!CONTACT_SUBJECTS.includes(subject)) {
    return { error: "Please choose a valid subject." };
  }
  if (message.length < 10 || message.length > 2000) {
    return { error: "Your message must be between 10 and 2000 characters." };
  }

  const value = { fullName, email, subject, message };
  if (phone) value.phone = phone;
  return { value };
}
