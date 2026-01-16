const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

app.get('/api/hume-token', async (req, res) => {
  try {
    const apiKey = process.env.HUME_API_KEY;
    const secretKey = process.env.HUME_SECRET_KEY;

    if (!apiKey || !secretKey) {
      return res.status(500).json({ error: 'Hume API keys not configured in .env' });
    }

    // Auth string encoding
    const authString = Buffer.from(`${apiKey}:${secretKey}`).toString('base64');

    const response = await fetch('https://api.hume.ai/oauth2-cc/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${authString}`,
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
      }),
    });

    const responseText = await response.text();
    
    if (!response.ok) {
      console.error('Error from Hume API:', response.status, responseText);
      return res.status(response.status).json({ error: 'Failed to fetch token', details: responseText });
    }

    const data = JSON.parse(responseText);
    
    if (data.access_token) {
      res.json({ accessToken: data.access_token });
    } else {
      res.status(response.status).json(data);
    }
  } catch (error) {
    console.error('Error fetching Hume token:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
