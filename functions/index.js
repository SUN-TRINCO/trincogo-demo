// =====================================================================
//  EASTERNGO Cloud Function: புதிய ஓட்டுநர் விண்ணப்பம் வந்ததும் நிர்வாகிக்கு Telegram அறிவிப்பு.
//
//  இரண்டு ரகசியங்களும் Google Secret Manager-இல் மட்டும் உள்ளன. இங்கே அவற்றின் பெயர்கள் மட்டுமே.
//  token-ஐயோ chat ID-ஐயோ எந்தக் கோப்பிலும் எழுத வேண்டாம்: இந்தக் கோப்புகள் GitHub-இல் எல்லோருக்கும் தெரியும்.
//  சேமிக்க / மாற்ற:  npx.cmd firebase functions:secrets:set TELEGRAM_BOT_TOKEN --project trincogo
//  மாற்றிய பிறகு function-ஐ மீண்டும் deploy செய்ய வேண்டும்.
// =====================================================================
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { sendTelegram } from './telegram.js';

const TOKEN = defineSecret('TELEGRAM_BOT_TOKEN');
const CHAT_ID = defineSecret('TELEGRAM_CHAT_ID');

// emulator-இல் எப்போதும் போலி வழங்கி (tests/functions.test.js): சோதனையிலிருந்து உண்மையான செய்தி ஒருபோதும் போகாது
const API = process.env.FUNCTIONS_EMULATOR === 'true' ? 'http://127.0.0.1:8099' : 'https://api.telegram.org';

// ஆவணம் "உருவாகும்போது" மட்டும்: ஏற்றல், நிராகரித்தல் (மாற்றங்கள்) இதை இயக்காது.
// நிராகரிக்கப்பட்டவர் மீண்டும் விண்ணப்பித்தால் ஆவணம் புதிதாக உருவாகும், அதனால் அறிவிப்பு வரும்.
export const notifyNewDriver = onDocumentCreated({
  document: 'drivers/{uid}',
  region: 'asia-south1',          // Firestore தரவுத்தளம் உள்ள அதே இடம்
  secrets: [TOKEN, CHAT_ID],
  retry: true,                    // தற்காலிகக் கோளாறு என்றால் மீண்டும் முயல
  maxInstances: 2,                // செலவுக்கு வரம்பு
  memory: '256MiB',
  timeoutSeconds: 30
}, async (event) => {
  if (event.data?.get('status') !== 'pending') return;
  const result = await sendTelegram(API, TOKEN.value(), CHAT_ID.value());
  if (result === 'sent') logger.info('Telegram: sent');
  else logger.error('Telegram: ' + result + '. Check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.');
});
