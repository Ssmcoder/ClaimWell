import {createContext,useContext} from 'react'
import type {Lang} from './shared'
import ui from './ui.json'
export const Locale=createContext<Lang>('en')
const table:Record<string,string[]>=ui
export const initial=():Lang=>{try{const l=localStorage.cwLang;return l==='hi'||l==='or'?l:'en'}catch{return 'en'}}
export const words=(l:Lang)=>(s:string)=>l==='en'?s:table[s]?.[l==='hi'?0:1]??s
export function useLanguage(){
 const l=useContext(Locale)
 const tr=(en:string,hi:string,or:string)=>l==='hi'?hi:l==='or'?or:en
 const date=(d:string)=>new Date(d).toLocaleDateString(l==='en'?'en-GB':l+'-IN',{day:'numeric',month:'short',year:'numeric'})
 return {l,tr,date,w:words(l)}
}
