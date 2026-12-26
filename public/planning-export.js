import {parsePlanningExport,previewPlanningImport} from './planner-import.js';
/** Check the exact download bytes, without editing or filtering the export.
 * This checks import compatibility, not backup completeness or future conflicts. */
export function preparePlanningExport(state,exportedAt=new Date().toISOString()){
 const text=JSON.stringify({...state,exportedAt},null,2);
 try{const imported=parsePlanningExport(text);previewPlanningImport({...imported,posts:[]},imported);return {text,importable:true,reason:null};}
 catch(error){return {text,importable:false,reason:error instanceof Error?error.message:'JSON-Import nicht möglich.'};}
}

// Fetch archive pages only for an explicit export. Never disturb the open
// archive page or offer an incomplete download after a concurrent edit.
export async function includeArchivedPosts(state,store){
 const count=store.archiveCount,posts=[...state.posts],ids=new Set(posts.map(p=>p.id));
 for(let offset=0;offset<count;){
  const page=await store.readArchive({offset,cache:false});
  if(page.total!==count||page.revision!==state.revision||!page.posts.length||
     page.posts.length+offset>count)throw Error('Archiv unvollständig.');
  for(const post of page.posts){
   if(ids.has(post.id))throw Error('Doppelter Beitrag.');
   ids.add(post.id);
   posts.push(post);
  }
  offset+=page.posts.length;
 }
 return {...state,posts};
}
