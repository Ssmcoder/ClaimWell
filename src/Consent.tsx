import { useLanguage } from './i18n'

export function Consent({ onAgree }: { onAgree: () => void }) {
  const { tr } = useLanguage()
  return (
    <section className="panel block consent">
      <h3>
        {tr(
          'Use Google Gemini for this check?',
          'इस जाँच में Google Gemini का उपयोग करें?',
          'ଯାଞ୍ଚ ପାଇଁ Google Gemini ବ୍ୟବହାର କରିବେ?',
        )}
      </h3>
      <p>
        {tr(
          'ClaimWell sends text to Google Gemini and general keywords to medical indexes. On the free tier, Google may use your text and responses to improve its products. Remove names, IDs and private health details first.',
          'ClaimWell पाठ Google Gemini को और सामान्य खोज शब्द चिकित्सा सूचियों को भेजता है। मुफ़्त सेवा में Google अपने उत्पाद सुधारने के लिए पाठ और उत्तरों का उपयोग कर सकता है। पहले नाम, आईडी और निजी स्वास्थ्य जानकारी हटाएँ।',
          'ClaimWell ଲେଖା Google Gemini କୁ ଏବଂ ସାଧାରଣ ଶବ୍ଦ ଚିକିତ୍ସା ସୂଚୀକୁ ପଠାଏ। ମାଗଣା ସେବାରେ Google ନିଜ ଉତ୍ପାଦ ସୁଧାରିବାକୁ ଲେଖା ଓ ଉତ୍ତର ବ୍ୟବହାର କରିପାରେ। ପ୍ରଥମେ ନାମ, ପରିଚୟ ଓ ବ୍ୟକ୍ତିଗତ ତଥ୍ୟ କାଢ଼ନ୍ତୁ।',
        )}
      </p>
      <button className="primary" onClick={onAgree}>
        {tr('Agree and continue', 'सहमत हूँ, आगे बढ़ें', 'ସହମତ, ଆଗକୁ ଯାଆନ୍ତୁ')}
      </button>
    </section>
  )
}

export function Privacy() {
  const { tr } = useLanguage()
  return (
    <>
      <p>
        {tr(
          'Emergency screening and exact library matches work locally. With consent, the server sends claim or article text to Google Gemini. On the free tier, Google may use inputs and replies to improve its products. Do not include personal, confidential or sensitive information.',
          'आपात जाँच और सटीक लाइब्रेरी मिलान यहीं होते हैं। सहमति पर सर्वर दावे या लेख का पाठ Google Gemini को भेजता है। मुफ़्त सेवा में Google उत्पाद सुधारने के लिए पाठ और उत्तरों का उपयोग कर सकता है। निजी या संवेदनशील जानकारी न दें।',
          'ଜରୁରୀ ଯାଞ୍ଚ ଓ ସଠିକ୍ ସଂଗ୍ରହ ମେଳ ଏଠାରେ ହୁଏ। ସମ୍ମତି ପରେ ସର୍ଭର ଦାବି କିମ୍ବା ଲେଖା Google Gemini କୁ ପଠାଏ। ମାଗଣା ସେବାରେ Google ଉତ୍ପାଦ ସୁଧାରିବାକୁ ଲେଖା ଓ ଉତ୍ତର ବ୍ୟବହାର କରିପାରେ। ବ୍ୟକ୍ତିଗତ ତଥ୍ୟ ଦିଅନ୍ତୁ ନାହିଁ।',
        )}
      </p>
      <p>
        {tr(
          'Local OCR reads screenshots on this device. Read with AI sends the visible image to Gemini after separate approval. Opening links contacts the publisher. Medical indexes receive search terms. These services and our host may log requests.',
          'स्थानीय OCR इसी डिवाइस पर तस्वीर पढ़ता है। एआई विकल्प अलग अनुमति लेकर दिख रही तस्वीर Gemini को भेजता है। लिंक खोलने पर प्रकाशक से संपर्क होता है। चिकित्सा सूचियों को खोज शब्द मिलते हैं। सेवाएँ और होस्ट अनुरोध दर्ज कर सकते हैं।',
          'ସ୍ଥାନୀୟ OCR ଯନ୍ତ୍ରରେ ଛବି ପଢ଼େ। ଏଆଇ ବିକଳ୍ପ ଅଲଗା ଅନୁମତି ପରେ ଦୃଶ୍ୟମାନ ଛବି Gemini କୁ ପଠାଏ। ଲିଙ୍କ ଖୋଲିଲେ ପ୍ରକାଶକଙ୍କୁ ଅନୁରୋଧ ଯାଏ। ଚିକିତ୍ସା ସୂଚୀକୁ ଖୋଜ ଶବ୍ଦ ଯାଏ। ସେବା ଓ ହୋଷ୍ଟ ଅନୁରୋଧ ରଖିପାରନ୍ତି।',
        )}
      </p>
      <p>
        {tr(
          'Browser dictation may send audio to its provider. Private mode keeps audio on this device. Results clear after 30 minutes. The server can reuse answers for three minutes. Language, voice preference and saved topics are stored in this browser.',
          'ब्राउज़र आवाज़ अपने प्रदाता को भेज सकता है। निजी मोड में आवाज़ यहीं रहती है। नतीजे 30 मिनट बाद हटते हैं। सर्वर तीन मिनट तक उत्तर दोबारा इस्तेमाल कर सकता है। भाषा, आवाज़ का विकल्प और सहेजे विषय ब्राउज़र में रहते हैं।',
          'ବ୍ରାଉଜର ସ୍ୱର ସେବା ପ୍ରଦାନକାରୀଙ୍କୁ ଅଡିଓ ପଠାଇପାରେ। ଗୋପନୀୟ ମୋଡ୍‌ରେ ସ୍ୱର ଏଠାରେ ରହେ। ଫଳ ୩୦ ମିନିଟ୍ ପରେ ହଟେ। ସର୍ଭର ତିନି ମିନିଟ୍ ପାଇଁ ଉତ୍ତର ପୁଣି ବ୍ୟବହାର କରିପାରେ। ଭାଷା, ସ୍ୱର ପସନ୍ଦ ଏବଂ ସଞ୍ଚିତ ବିଷୟ ବ୍ରାଉଜରରେ ରହେ।',
        )}
      </p>
    </>
  )
}
