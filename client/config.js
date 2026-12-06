// Where the backend (API + Socket.IO) lives.
//   ""  → same origin (local dev: the Node server serves this page itself)
//   "https://your-service.onrender.com" → client hosted separately (Vercel)
// On Vercel this file is regenerated at build time from the SERVER_URL env var
// (see client/vercel.json), so you normally don't edit it by hand.
window.APP_CONFIG = { SERVER_URL: "" };
