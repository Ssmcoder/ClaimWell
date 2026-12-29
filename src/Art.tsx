export function Art({name}:{name:string}){
const drawings:Record<string,React.ReactNode>={
orange:<><circle cx="30" cy="39" r="21" fill="#ff922e"/><path d="M30 20C31 8 41 3 53 7 49 18 42 22 30 20" fill="#39995f"/><path d="M29 20 23 8" stroke="#317e49" strokeWidth="4" strokeLinecap="round"/><circle cx="44" cy="45" r="18" fill="#ffd963" stroke="#fff4cc" strokeWidth="3"/>{[0,45,90,135].map(a=><path key={a} d="M44 28v34" stroke="#fff4cc" strokeWidth="2" transform={'rotate('+a+' 44 45)'}/>)}</>,
pills:<g transform="rotate(30 36 36)"><rect x="13" y="11" width="25" height="52" rx="12" fill="#fcfcff" stroke="#939cdb" strokeWidth="2"/><path d="M12 36V22a13.5 13.5 0 0 1 27 0v14" fill="#7187e1"/><path d="M19 25v-4q0-5 5-5" stroke="#bbceff" fill="none" strokeLinecap="round" strokeWidth="4"/><circle cx="51" cy="38" r="13" fill="#ed7f72"/><circle cx="50" cy="35" r="13" fill="#ffada6"/><path d="M37 35h26" stroke="#df746b" strokeWidth="2"/></g>,
shoe:<g transform="rotate(-16 36 36)"><path d="M7 42q6-3 9-22l7 1 7 8 11-7c8 11 13 16 24 20l1 9-57 1Z" fill="#19aa89"/><path d="M7 46h59v9H12q-7 0-5-9" fill="white" stroke="#4f9e8a" strokeWidth="2"/><path d="M36 28l-6 7m13-4-6 7m12-3-6 7" stroke="white" strokeWidth="3" strokeLinecap="round"/><path d="M15 29 26 40H9" fill="#19695c"/></g>,
honey:<><rect x="15" y="19" width="42" height="44" rx="11" fill="#efa02b"/><rect x="18" y="11" width="36" height="10" rx="3" fill="#97623a"/><rect x="14" y="30" width="44" height="22" rx="2" fill="#fff7ca"/><path d="M36 32q-15 16 0 17 15-1 0-17" fill="#df8825"/></>,
water:<path d="M36 6C31 20 14 32 14 44a22 22 0 0 0 44 0C58 32 40 16 36 6" fill="#50aacc" stroke="#2387ad" strokeWidth="2"/>,
leaf:<><path d="M15 55C0 21 46 18 56 6 71 46 39 64 15 55" fill="#41ac72"/><path d="M10 61 48 27" stroke="#247753" strokeWidth="4" strokeLinecap="round"/></>,
moon:<path d="M55 51C42 72 4 56 9 30Q12 13 32 9 15 47 55 51" fill="#7586d2"/>,
sun:<circle cx="36" cy="36" r="22" fill="#ffa940" stroke="#fcd46e" strokeWidth="9"/>}
return <span className={'art '+name}><svg viewBox="0 0 72 72" aria-hidden="true">{drawings[name]||drawings.leaf}</svg></span>}
