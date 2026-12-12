// The link restores the current queue row, even when the initial filter hides drafts.
// It never loads an editor, authorizes a request or sends content to a provider.
export function linkBackToPost(postId,doc=document) {
  if(typeof postId!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(postId)) return;
  const link=doc.getElementById?.('queue')??doc.querySelector?.('a.back-link[href="/#connections"]');
  if(!link) return;
  link.href='/#queue?post='+postId;
  if(link.id!=='queue') {
    const icon=link.querySelector('svg');
    link.replaceChildren(...(icon?[icon]:[]),'Zur Queue');
  }
}
