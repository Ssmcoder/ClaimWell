import {CirclePlay,ArrowUpRight} from 'lucide-react'
import {useLanguage} from './i18n'
// IDs checked against the NLM MedlinePlus anatomy video index.
// A related education video is never evidence for an individual paper.
const index=[
 [
  "000072",
  "hypertension|high blood pressure",
  "High blood pressure",
  "उच्च रक्तचाप",
  "ଉଚ୍ଚ ରକ୍ତଚାପ"
 ],
 [
  "000013",
  "blood pressure",
  "Blood pressure",
  "रक्तचाप",
  "ରକ୍ତଚାପ"
 ],
 [
  "000039",
  "cough(?:s|ing)?",
  "Coughing",
  "खाँसी",
  "କାଶ"
 ],
 [
  "000073",
  "immunity|immune (?:system|response)",
  "Immune response",
  "प्रतिरक्षा प्रतिक्रिया",
  "ପ୍ରତିରକ୍ଷା ପ୍ରତିକ୍ରିୟା"
 ],
 [
  "000075",
  "kidney stones?|renal calculi",
  "Kidney stones",
  "गुर्दे की पथरी",
  "ବୃକ୍କ ପଥର"
 ],
 [
  "000137",
  "vaccin(?:ation|e|es)|immunization",
  "Vaccines",
  "टीके",
  "ଟିକା"
 ],
 [
  "000061",
  "gout",
  "Gout",
  "गाउट",
  "ଗାଉଟ୍"
 ],
 [
  "000068",
  "heartburn|acid reflux",
  "Heartburn",
  "सीने में जलन",
  "ଛାତି ଜ୍ୱଳନ"
 ],
 [
  "000092",
  "osteoarthritis",
  "Osteoarthritis",
  "ऑस्टियोआर्थराइटिस",
  "ଅଷ୍ଟିଓଆର୍ଥ୍ରାଇଟିସ୍"
 ],
 [
  "000093",
  "osteoporosis|bone loss",
  "Osteoporosis",
  "ऑस्टियोपोरोसिस",
  "ଅଷ୍ଟିଓପୋରୋସିସ୍"
 ],
 [
  "000119",
  "snoring|snore",
  "Snoring",
  "खर्राटे",
  "ଘୁଙ୍ଗୁଡ଼ି"
 ],
 [
  "000133",
  "(?:peptic|gastric|stomach) ulcers?",
  "Stomach ulcer",
  "पेट का अल्सर",
  "ପେଟର ଘା"
 ],
 [
  "000011",
  "blood clots?|blood clotting",
  "Blood clotting",
  "खून का थक्का",
  "ରକ୍ତ ଜମାଟ"
 ],
 [
  "000037",
  "coronary (?:artery |heart )?disease",
  "Coronary artery disease",
  "कोरोनरी धमनी रोग",
  "କରୋନାରୀ ଧମନୀ ରୋଗ"
 ],
 [
  "000040",
  "diabetic retinopathy|diabetic eye",
  "Diabetes and the retina",
  "मधुमेह और रेटिना",
  "ମଧୁମେହ ଓ ରେଟିନା"
 ],
 [
  "000104",
  "red blood cells?|an[ae]+mia",
  "Red blood cell production",
  "लाल रक्त कोशिकाएँ कैसे बनती हैं",
  "ଲୋହିତ ରକ୍ତ କଣିକାର ସୃଷ୍ଟି"
 ],
 [
  "000123",
  "strokes?",
  "Stroke",
  "स्ट्रोक",
  "ଷ୍ଟ୍ରୋକ୍"
 ],
 [
  "000125",
  "sunburn|uv exposure|sun damage",
  "Sun exposure and skin",
  "धूप और त्वचा",
  "ଖରା ଓ ଚର୍ମ"
 ]
]
export function TopicVideo({terms}:{terms:string}){
 const {tr}=useLanguage()
 const match=index.find(([,pattern])=>new RegExp('\\b(?:'+pattern+')\\b','i').test(terms))
 if(!match)return null
 const [id,,en,hi,or]=match
 return <a className="clip" href={'https://medlineplus.gov/ency/anatomyvideos/'+id+'.htm'} target="_blank" rel="noopener noreferrer">
 <CirclePlay/><div><b>{tr('Health video','स्वास्थ्य वीडियो','ସ୍ୱାସ୍ଥ୍ୟ ଭିଡିଓ')} · {tr(en,hi,or)}</b>
 <small>MedlinePlus · {tr('English · Background on this topic','अंग्रेज़ी · विषय की जानकारी','ଇଂରାଜୀ · ବିଷୟର ତଥ୍ୟ')}</small></div><ArrowUpRight/></a>
}
