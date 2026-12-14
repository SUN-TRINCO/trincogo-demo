// =====================================================================
//  Telegram-க்கு ஒரு செய்தி அனுப்புதல்.
//  token இணைப்பின் (URL) உள்ளேயே இருக்கும். அதனால் URL-ஐயோ, fetch தரும் மூலப் பிழையையோ
//  ஒருபோதும் பதிவேட்டில் (log) எழுதக் கூடாது; நிலை எண்ணை (401, 500 ...) மட்டும் எழுதுகிறோம்.
// =====================================================================

// பெயர், NIC, தொலைபேசி எதுவும் இதில் சேர்க்க வேண்டாம்: Telegram வெளி நிறுவனம்.
export const MESSAGE = 'EASTERNGO: புதிய ஓட்டுநர் விண்ணப்பம்\nhttps://sun-trinco.github.io/trincogo-demo/admin.html';

// திரும்பத் தருவது: 'sent', அல்லது 'rejected 401' போன்றது (மீண்டும் முயன்றும் பயனில்லை: தவறான token, தவறான chat ID, bot தடுக்கப்பட்டது).
// தற்காலிகக் கோளாறு என்றால் பிழை எறியும்; Google சிறிது நேரம் கழித்துத் தானாக மீண்டும் அழைக்கும்.
export async function sendTelegram(api, token, chatId, wait = 10000) {
  let status;
  try {
    const r = await fetch(`${api}/bot${token.trim()}/sendMessage`, {      // trim: ஒட்டும்போது சேர்ந்த வெற்றிடம், வரி முறிவு நீங்க
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId.trim(), text: MESSAGE, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(wait)
    });
    status = r.status;
    await r.body?.cancel();
  } catch {
    throw new Error('Telegram: no answer');                              // மூலப் பிழை வேண்டுமென்றே இணைக்கப்படவில்லை
  }
  if (status === 200) return 'sent';
  if (status === 429 || status >= 500) throw new Error('Telegram: status ' + status);
  return 'rejected ' + status;
}
