<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# VisioMeet AI

Intelligent video conferencing platform for educators and students with real-time AI speech-to-diagram visual assistance.

## Project Structure

- `backend/` — Express API, Socket.IO signaling & streaming, Mongoose/local store, and AI integrations (`Gemini`, `Deepgram`, `Unsplash`)
- `frontend/` — React + Vite + Tailwind CSS client application

## Run Locally

**Prerequisites:** Node.js

1. Install dependencies (from the repository root):
   `npm install`
2. Copy `.env.example` to `.env` (in the root or `backend/.env`) and set `GEMINI_API_KEY` and any optional service keys.
3. Run both backend and frontend in development:
   `npm run dev`

You can also run each folder independently:
- Backend only: `cd backend && npm run dev` (runs on `http://localhost:3000`)
- Frontend only: `cd frontend && npm run dev` (runs on `http://localhost:5173`, proxying `/api` and `/socket.io` to `http://localhost:3000`)
