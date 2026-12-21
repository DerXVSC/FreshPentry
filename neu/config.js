// FreshPantry – Konfiguration (öffentliche Web-Konfiguration, kein Geheimnis)
window.FP_CONFIG = {
  firebase: {
    apiKey: "AIzaSyAOealN0NxXodpTQyJzmodqYePfwytUEWI",
    authDomain: "freshpentry.firebaseapp.com",
    projectId: "freshpentry",
    storageBucket: "freshpentry.firebasestorage.app",
    messagingSenderId: "534184294126",
    appId: "1:534184294126:web:2bda132c0fcc4ff09c25ff"
  },
  // reCAPTCHA-Enterprise-Websiteschlüssel für App Check (nötig für die KI). Leer = KI aus.
  recaptchaKey: "6Lf-Sk0uAAAAAHSTyxqgbv3Cuh3mjmE9pJtJKe6q",
  // Gemini-Modelle in dieser Reihenfolge probieren (Gratis-Kontingent)
  aiModels: ["gemini-3.1-flash-lite", "gemini-2.5-flash-lite"]
};
