import {execFileSync} from 'node:child_process'
import {relative} from 'node:path'
import {fileURLToPath} from 'node:url'
/** Replay committed code against identical local data without changing the working tree. */
export function reviewBaselinePlugins(){
 const revision=process.env.OPAX_REVIEW_BASE
 if(!revision)return []
 if(!/^[a-f0-9]{7,40}$/.test(revision))throw Error('OPAX_REVIEW_BASE must be a commit id')
 const root=fileURLToPath(new URL('../../../',import.meta.url))
 execFileSync('git',['cat-file','-e',`${revision}^{commit}`],{cwd:root,stdio:'ignore'})
 return [{name:'review-committed-baseline',setup(build){build.onLoad({filter:/\/portal\/(?:src|public)\/.*\.(?:ts|mjs|js)$/},({path})=>{
   const file=relative(root,path)
   try{return {contents:execFileSync('git',['show',`${revision}:${file}`],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}),loader:path.endsWith('.ts')?'ts':'js'}}catch{return null}
 })}}]
}
