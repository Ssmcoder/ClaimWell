import {useState} from 'react'
import {api,labels,states,type Entry} from './shared'
type Item=Entry&{proposal:string}
type Queue={models:boolean,validators:{source:string,status:string,checked:string}[],records:Item[],reports:{subject:string,receipt:string,issue:string,status:string}[],packets:{claims:string[],level:string}[]}
export function Staff({reload}:{reload:()=>void}){
 const [token,key]=useState(''),[data,put]=useState<Queue>(),[error,err]=useState(''),[reason,change]=useState('Needs verification')
 const [summary,output]=useState(''),[topic,choose]=useState('vitamin-c')
 async function challenge(){output('Awaiting two local model checks…');try{const c=await api('staff/challenge/'+topic,{},'POST',token,AbortSignal.timeout(125000));output('Draft statement: '+c.claim+' · First model: '+c.judge.stance+' · Second model: '+c.verifier.stance+' · Human review required.')}catch(e:any){output(e.message)}}
 async function load(){try{err('');put(await api<Queue>('staff',undefined,'GET',token))}catch(e:any){err(e.message);put(undefined)}}
 async function act(subject:string,action:string,receipt=''){try{await api('staff/action',{subject,action,reason,receipt},'POST',token);await load();reload()}catch(e:any){err(e.message)}}
 return <section className="story"><h1>Review desk</h1><p>Local editorial controls only. Reviewing sources here cannot grant medical approval or publish a verdict.</p>
 {!data?<form className="row" onSubmit={e=>{e.preventDefault();load()}}><input required placeholder="Private code from the launcher" aria-label="Private reviewer code" type="password" autoComplete="off" value={token} onChange={e=>key(e.target.value)}/><button className="primary">Unlock</button></form>:<>
 <div className="row"><button className="soft" onClick={load}>Refresh</button><button onClick={()=>{put(undefined);key('')}}>Lock desk</button></div>
 <h2>Submitted for review</h2><p>{data.packets.length} private requests · expire with the session</p>
 {data.packets.map((p,i)=><div key={i} className="explain"><b>{p.level}</b>{p.claims.join(' • ')}</div>)}
 <h2>Reports</h2>{!data.reports.length&&<p>No local reports yet.</p>}
 {data.reports.map(r=><div key={r.receipt} className="between"><span>{r.issue} · {r.subject} · {r.status}</span>{r.status==='open'&&<button onClick={()=>act(r.subject,'resolve',r.receipt)}>Resolve</button>}</div>)}
 <h2>Maintenance</h2>
 <p>{data.validators.length?data.validators.length+' source checks logged.':'The network monitor is off or has not run. Run python -m server.maintenance to check the source links.'}</p>
 {data.validators.map(v=><small key={v.source}>{v.source} · HTTP {v.status} · {v.checked.slice(0,10)}</small>)}
 <h3>Independent draft check</h3>{data.models?<><p>Compare two local models against our summary only. This cannot verify the original research.</p><div className="row"><select value={topic} onChange={e=>choose(e.target.value)}>{data.records.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select><button className="soft" onClick={challenge}>Run comparison</button></div><p>{summary}</p></>:<p>Optional Ollama reviewers are off. No cloud inference or automatic verdicts.</p>}
 <h2>Source notes</h2>
 <label>Reason for next action <select value={reason} onChange={e=>change(e.target.value)}>{['Needs verification','New evidence','Safety concern','Sources checked','Report handled','Source changed'].map(x=><option key={x}>{x}</option>)}</select></label>
 {data.records.map(e=><details key={e.id}><summary>{e.title} · {states[e.state]}</summary><p>{e.summary} {e.explanation}</p><p>Scope • {e.population} • {e.outcome}</p>{e.sources?.map(s=><p key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></p>)}<details><summary>Show draft label after independent assessment</summary>{labels[e.proposal]}</details>
 <div className="row">{['hold','withdraw'].includes(e.state)?<button className="soft" onClick={()=>act(e.id,'reset')}>Restore draft</button>:Object.entries({hold:'Hold',withdraw:'Withdraw',verify:'Mark sources checked',request_review:'Request review'}).map(([a,t])=><button key={a} className="soft" onClick={()=>act(e.id,a)}>{t}</button>)}</div></details>)}</>}
 {error&&<p role="alert">{error}</p>}</section>
}
