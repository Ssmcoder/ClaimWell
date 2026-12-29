import {useState} from 'react'
import {BookOpen} from 'lucide-react'
import {useLanguage} from './i18n'
import {useLabels} from './Evidence'

export function Training(){
 const {tr}=useLanguage(),labels=useLabels()
 const cases=[
 ['strong_science',tr('Independent reviews agree for this exact group and outcome.','इस समूह और परिणाम पर स्वतंत्र समीक्षाएँ सहमत हैं।','ଏହି ଗୋଷ୍ଠୀ ଓ ଫଳ ଉପରେ ସ୍ୱାଧୀନ ସମୀକ୍ଷା ଏକମତ।')],
 ['mixed_or_misleading',tr('The benefit was seen only in a small subgroup.','लाभ केवल छोटे उपसमूह में मिला।','ଲାଭ କେବଳ ଛୋଟ ଉପଗୋଷ୍ଠୀରେ ମିଳିଲା।')],
 ['unproven',tr('Only cells in a lab were studied. Human effects are unknown.','केवल प्रयोगशाला में कोशिकाओं पर अध्ययन हुआ। लोगों पर असर अज्ञात है।','କେବଳ ପରୀକ୍ଷାଗାରର କୋଷ ଅଧ୍ୟୟନ ହୋଇଛି। ମଣିଷଙ୍କ ପ୍ରଭାବ ଅଜଣା।')],
 ['debunked',tr('Direct, consistent evidence contradicts the claim.','लगातार प्रत्यक्ष साक्ष्य दावे के विरुद्ध हैं।','ପ୍ରତ୍ୟକ୍ଷ ଓ ସୁସଙ୍ଗତ ପ୍ରମାଣ ଦାବି ବିରୋଧରେ ଅଛି।')],
 ['cant_assess',tr('The source could not be reached or the wording is unclear.','स्रोत उपलब्ध नहीं या कथन अस्पष्ट है।','ସୂତ୍ର ମିଳିଲା ନାହିଁ ବା ବାକ୍ୟ ଅସ୍ପଷ୍ଟ।')]]
 const [k,choose]=useState(0),[risky,risk]=useState(false)
 return <div className="research"><h3><BookOpen/>{tr('Try a fictional case','काल्पनिक उदाहरण','କଳ୍ପିତ ଉଦାହରଣ')}</h3>
 <p>{tr('A message says a product prevents an illness. Explore what each label means.','संदेश कहता है कि कोई उत्पाद बीमारी रोकता है। हर श्रेणी का अर्थ देखें।','ସନ୍ଦେଶ କହେ ଏକ ଦ୍ରବ୍ୟ ରୋଗ ରୋକେ। ପ୍ରତି ଶ୍ରେଣୀର ଅର୍ଥ ଦେଖନ୍ତୁ।')}</p>
 <div className="row chips">{cases.map(([key],i)=><button key={i} aria-pressed={i===k} onClick={()=>choose(i)}>{labels[key]}</button>)}</div>
 <p role="status">{cases[k][1]}</p>
 <label className="row"><input type="checkbox" checked={risky} onChange={e=>risk(e.target.checked)}/>{tr('The message also says to stop treatment.','संदेश इलाज रोकने को भी कहता है।','ସନ୍ଦେଶ ଚିକିତ୍ସା ବନ୍ଦ କରିବାକୁ ମଧ୍ୟ କହେ।')}</label>
 {risky&&<div role="alert" className="warning danger">{tr('Result withheld. Never change treatment based on a forward.','नतीजा रोका गया। संदेश के आधार पर इलाज न बदलें।','ଫଳ ରୋକାଗଲା। ସନ୍ଦେଶ ଦେଖି ଚିକିତ୍ସା ବଦଳାନ୍ତୁ ନାହିଁ।')}</div>}</div>
}
