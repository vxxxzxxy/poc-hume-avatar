# Hume AI PoC - Talking Head with EVI

This project is a Proof of Concept (PoC) that integrates the Hume AI API (Empathic Voice Interface - EVI) with an animated 3D avatar using `TalkingHead` and `HeadAudio`.

## Project Structure

The project is divided into two parts:

- **backend/**: Express server responsible for authentication with Hume AI and generating access tokens.
- **frontend/**: React (Vite) application that manages the user interface, the connection with Hume AI, and the avatar animation.

## Prerequisites

- Node.js (v18 or higher recommended)
- A [Hume AI](https://hume.ai/) account to obtain API credentials.

## Configuration and Execution

### 1. Clone the repository

```bash
git clone <repository-url>
cd poc-hume
```

### 2. Backend Configuration

1. Enter the backend folder:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file in the root of the `backend/` folder with your Hume credentials:
   ```env
   HUME_API_KEY=your_api_key_here
   HUME_SECRET_KEY=your_secret_key_here
   PORT=5000
   ```
4. Start the server:
   ```bash
   npm start
   ```
   The server will run on `http://localhost:5000`.

### 3. Frontend Configuration

1. Open a new terminal and enter the frontend folder:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file in the root of the `frontend/` folder:
   ```env
   HUME_EVI_CONFIG_ID=your_config_EVI_id_here
   ```
4. Start the application in development mode:
   ```bash
   npm run dev
   ```
4. Open your browser at the indicated address (usually `http://localhost:5173`).

## Using the Application

1. Upon loading the page, the frontend will automatically request a token from the backend.
2. Click on **"Start Conversation"**. You will be asked for permission to access the microphone.
3. The avatar (Julia) will appear and start reacting to your voice once the connection with Hume AI is established.
4. You can mute your microphone or end the conversation with the on-screen controls.
5. Below the chat, you can see the emotions detected in real-time by Hume AI.

## Technologies Used

- **Frontend**: React, Vite, TypeScript, Tailwind CSS, Three.js.
- **Backend**: Node.js, Express, dotenv.
- **AI**: [Hume AI EVI](https://dev.hume.ai/docs/empathic-voice-interface-evi/overview).
- **Animation**: [TalkingHead](https://github.com/met4citizen/TalkingHead) and [HeadAudio](https://github.com/met4citizen/HeadAudio).
