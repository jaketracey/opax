import {MONTHS,shortDate} from './format.js';
const root=document.querySelector('#community-content'),message=document.querySelector('#community-message');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>shortDate(new Date(v*1000));
const sentAt=v=>{const d=new Date(v*1000);return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${d.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'})}`;};
const link=(view,extra='')=>'/community?view='+view+extra;
const params=()=>new URLSearchParams(location.search);
let deletionChallenge=null;
let signInToken=new URLSearchParams(location.hash.slice(1)).get('token'),state={},revision=0;
if(signInToken)history.replaceState(null,'','/community?view=signin');
// Signing in to connect an AI tool: /oauth/authorize sends readers here with next=. Remember it for the tab the
// emailed link opens, and go back once signed in. Only that one same-site address is ever followed.
const CONNECT_NEXT='opax-connect-next';
{const next=new URLSearchParams(location.search).get('next');if(next&&/^\/oauth\/authorize\?[\x21-\x7e]{1,4000}$/.test(next)){try{localStorage.setItem(CONNECT_NEXT,JSON.stringify({next,at:Date.now()}))}catch{}history.replaceState(null,'','/community?view=signin')}}
function resumeConnect(){try{const saved=JSON.parse(localStorage.getItem(CONNECT_NEXT)||'null');if(!saved)return false;localStorage.removeItem(CONNECT_NEXT);if(typeof saved.next!=='string'||!/^\/oauth\/authorize\?[\x21-\x7e]{1,4000}$/.test(saved.next)||Date.now()-saved.at>1800000)return false;location.assign(saved.next);return true}catch{return false}}
// Every message a reader sees is a plain sentence: the API's own, or this one when the service cannot be reached.
const UNREACHABLE='The community could not be reached just now.';
async function api(path,method='GET',data){let r;try{r=await fetch('/api/community/'+path,{method,credentials:'same-origin',headers:data?{'content-type':'application/json'}:{},body:data?JSON.stringify(data):undefined})}catch{throw new Error(UNREACHABLE)}let body;try{body=await r.json()}catch{throw new Error(UNREACHABLE)}if(!r.ok){const error=new Error(body.error||'This action could not be completed.');error.status=r.status;throw error}return body}
function notice(text){
 message.textContent=text;
 message.setAttribute('tabindex','-1');
 message.focus({preventScroll:true});
 window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function loadingButton(button,kind){
 const original=button.innerHTML;
 const label={signin:'Sending link…',consume:'Signing in…',profile:'Saving…',thread:'Posting…',reply:'Posting…',key:'Creating API key…'}[kind]||'Saving…';
 button.disabled=true;
 button.setAttribute('aria-busy','true');
 message.textContent=label;
 if(kind==='deletion-code'||kind==='delete-account'){const status=document.querySelector('#deletion-status');if(status)status.textContent=kind==='deletion-code'?'Sending a deletion code…':'Deleting your account…';}
 return ()=>{if(button.isConnected){button.innerHTML=original;button.disabled=false;button.removeAttribute('aria-busy')}};
}
async function refresh(){const previous=state.member?.id;state=await api('status');if(previous!==state.member?.id)deletionChallenge=null;updateNavigation()}
function go(view,extra=''){history.pushState(null,'',link(view,extra));message.textContent='';render();document.querySelector('#community-main').focus({preventScroll:true});window.scrollTo(0,0)}
function accountNav(){return `<nav class="ui-tabs community-tabs community-account-nav" aria-label="Your account"><a href="${link('account')}">Profile</a><a href="${link('lists')}">Reading lists</a><a href="${link('settings')}">Privacy & messages</a><a href="${link('tools')}">Connected tools</a></nav>`}

// Only a public document slug can be prefilled. Never pass along a search, private link or token.
function recordSource(value=params().get('source')){
 return typeof value==='string'&&/^\/doc\/[\w-][\w.-]{0,594}$/.test(value)?value:'';
}
const sourceQuery=source=>source?'&source='+encodeURIComponent(source):'';
// The email may open in a different tab. Save the section only on a successful request.
// Do not persist private searches, conversation IDs, credentials or arbitrary return URLs.
const COMMUNITY_NEXT='opax-community-next';
const returnViews=['members','messages','activity','moderation','new-thread','lists','settings','tools'];
function signInDestination(view=params().get('view'),source=recordSource(),email=location.hash==='#email-notifications'){
 if(!returnViews.includes(view))return null;
 return {view,source:['new-thread','lists'].includes(view)?recordSource(source):'',email:view==='settings'&&email===true};
}
function rememberDestination(destination){
 try{
  if(!destination)localStorage.removeItem(COMMUNITY_NEXT);
  else localStorage.setItem(COMMUNITY_NEXT,JSON.stringify({...destination,at:Date.now()}));
 }catch{/* Signing in still works when storage is disabled. */}
}
function savedDestination(){
 try{
  const saved=JSON.parse(localStorage.getItem(COMMUNITY_NEXT)||'null');
  if(saved&&Number.isFinite(saved.at)&&saved.at<=Date.now()&&Date.now()-saved.at<900000)
   return signInDestination(saved.view,saved.source,saved.email);
  localStorage.removeItem(COMMUNITY_NEXT);
 }catch{/* Use the account page if storage is unavailable. */}
 return null;
}
function signin(destination=null){
 const prompt={members:'find members',messages:'read your messages',activity:'see your activity',moderation:'review moderation reports','new-thread':'start a discussion',lists:'use your reading lists',settings:'manage your privacy and messages',tools:'manage connected tools'}[destination?.view];
 const note=destination?.view==='moderation'?'<p class="community-access-note">Only moderators can review reports.</p>':'';
 const intro=destination?(signInToken?'Continue to return to the page you requested.':'Open your email link in this browser to return to this page.'):'Save your reading, compare notes and follow the public record together.';
 return `<div class="ui-page-head"><h1>${prompt?'Sign in to '+prompt:'A place in the community.'}</h1><p class="ui-lede">${intro}</p></div>${tabs()}<div class="community-columns"><section>${note}${signInToken?'<form class="community-form" data-form="consume"><p>Your email link is ready. Continue to sign in.</p><button class="ui-button" data-variant="primary">Continue to OPAX</button></form>':`<form class="community-form" data-form="signin"><label class="ui-field">Email address<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com" class="ui-input"></label><button class="ui-button" ${!state.enabled?'disabled':''} data-variant="primary">Email me a sign-in link</button><small>No password to remember. Your link works once and expires in 15 minutes. Joining is free. Accounts are for people aged 16 and over.</small><small>By joining, you agree to the <a href="${link('guidelines')}">community guidelines</a>. <a href="/privacy">How we use your account details</a>.</small></form>`}</section><aside class="community-side"><h2>The record stays open.</h2><p>You do not need an account to search OPAX, read a speech or explore the money map.</p><p>Your account brings reading lists, discussions and connected tools together.</p></aside></div>`}
// A failed page is one plain sentence with a way on: try again, or back to the community when retrying cannot help.
function errorState(text,retry=true){return `<div class="community-error"><p role="alert">${esc(text)}</p>${retry?'<button class="ui-button" type="button" data-action="retry">Try again</button>':'<a href="/community">Back to the community</a>'}</div>`}
function threadRow(t,level=2){return `<article class="community-row community-thread-row">${memberByline(t)}<h${level}><a href="${link('thread','&id='+encodeURIComponent(t.id))}">${esc(t.title)}</a></h${level}><p class="community-thread-excerpt">${esc(t.body.slice(0,220))}${t.body.length>220?'…':''}</p>${t.source_path?'<span class="community-small community-source-hint">Source linked</span>':''}${threadSocial(t)}</article>`}
// Community social views. Private message drafts stay in memory for this tab.
const messageDrafts=new Map();
let activeConversation=null,polling=false;
const icons={like:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',save:'<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4Z"/>',reply:'<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/>',share:'<path d="M12 16V3m-5 5 5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'};
const icon=name=>`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
// Members have no portraits: a blank circle, as for people without one elsewhere, never initials.
const avatar=()=>'<span class="community-avatar" aria-hidden="true"></span>';
const stamp=t=>`<time datetime="${new Date(t*1000).toISOString()}" title="${esc(new Date(t*1000).toLocaleString('en-AU'))}">${date(t)}</time>`;
const prose=body=>String(body||'').trim().split(/\n\s*\n/).filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join('');
function emptyState(title,body,action=''){return `<div class="community-empty"><h2>${title}</h2><p>${body}</p>${action}</div>`}
// An unread count is a status label with the active tone.
function badge(n,label){return n?`<span class="ui-status community-count" data-tone="active" aria-label="${n} unread ${label}">${n>99?'99+':n}</span>`:''}
const titles={moderation:'Moderation reports','new-thread':'Start a discussion',guidelines:'Community guidelines',signin:'Sign in',list:'Reading list',home:'Discussions',members:'Members',messages:'Messages',activity:'Activity',account:'Your account',settings:'Privacy & messages',lists:'Reading lists',tools:'Connected tools',thread:'Discussion',member:'Member profile'};
const accountViews=['account','settings','lists','list','tools','delete-account','signin'];
// The community's own tabs. Each view draws them straight after its page head
// (title, lede, actions), as the research-mode tabs follow the Ask title, so
// every title opens where other pages' do. Members needs an account, so it waits for sign-in.
function navigationLinks(){
 const view=params().get('view')||'home',signedIn=state.member||state.can_delete_account;
 const items=[['home','Discussions'],...(state.member?[['members','Members'],['messages','Messages'],['activity','Activity']]:[])];
 const navigation=items.map(([key,label])=>`<a href="${key==='home'?'/community':link(key)}" ${view===key||(key==='home'&&['thread','new-thread'].includes(view))||(key==='members'&&view==='member')?'aria-current="page"':''}>${label}${key==='messages'?badge(state.unread?.messages,'messages'):key==='activity'?badge(state.unread?.activity,'updates'):''}</a>`).join('')+`<a class="community-account-link" href="${link(signedIn?'account':'signin')}" ${accountViews.includes(view)&&(view!=='list'||state.member)?'aria-current="page"':''}>${signedIn?'Your account':'Sign in'}</a>`;
 return navigation;
}
const tabs=()=>`<nav class="ui-tabs community-nav" id="community-navigation" aria-label="Community">${navigationLinks()}</nav>`;
function updateNavigation(){
 const view=params().get('view')||'home',nav=document.querySelector('#community-navigation'),navigation=navigationLinks();if(nav&&nav.innerHTML!==navigation)nav.innerHTML=navigation;
 document.title=(titles[view]||'Community')+' · OPAX community';
}
function followButton(member,following=false){return `<button class="ui-button" data-ui-size="compact" data-action="follow" data-name="${esc(member.name)}" data-id="${esc(member.id)}" aria-pressed="${!!following}" aria-label="${following?'Unfollow':'Follow'} ${esc(member.name)}">${following?'Following':'Follow'}</button>`}
function threadSocial(t,detail=false){return `<div class="community-social-actions">${state.member?`<button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="like" data-id="${esc(t.id)}" aria-pressed="${!!t.liked}" aria-label="${t.liked?'Unlike':'Like'} discussion">${icon('like')}<span>${t.likes||0}</span><span class="community-action-label">${t.likes===1?'like':'likes'}</span></button>`:`<span class="community-social-count">${icon('like')}${t.likes||0} ${t.likes===1?'like':'likes'}</span>`}<a class="ui-button" data-ui-size="compact" data-variant="quiet" href="${link('thread','&id='+encodeURIComponent(t.id))}#replies">${icon('reply')}${t.replies||0} ${t.replies===1?'reply':'replies'}</a>${state.member?`<button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="save" data-id="${esc(t.id)}" aria-pressed="${!!t.saved}">${icon('save')}<span>${t.saved?'Saved':'Save'}</span></button>`:''}${detail?`<button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="share-thread" data-id="${esc(t.id)}">${icon('share')}Copy link</button>`:''}</div>`}
function memberByline(item){if(item.member_id===null)return '<div class="community-byline"><span>Deleted account</span></div>';return `<div class="community-byline">${avatar(item.display_name)}<div><a href="${link('member','&id='+encodeURIComponent(item.member_id))}">${esc(item.display_name||'Community member')}</a><span class="community-small">${stamp(item.created_at)}</span></div></div>`}
function pageLinks(view,more,extra=''){const page=Math.max(0,Number(params().get('page'))||0);return page||more?`<nav class="community-pagination" aria-label="Pages">${page?`<a href="${link(view,extra+'&page='+(page-1))}">Previous</a>`:''}<span class="community-small">Page ${page+1}</span>${more?`<a href="${link(view,extra+'&page='+(page+1))}">Next</a>`:''}</nav>`:''}
// Signed out, the welcome holds the page's one sign-in prompt; rows that need an account wait for sign-in.
function discussionGuide(showExamples){
 return `<div class="community-guide"><a href="${link('guidelines')}">Community guidelines</a>
 <details ${showExamples?'open':''}><summary>Examples for a first discussion</summary>
 <p>“What changed between versions of this bill?” <a href="/bills">Find a bill</a></p>
 <p>“Which projects received funding in my area?” <a href="/money/grants">Explore grants</a></p>
 </details></div>`;
}
async function homePage(){
 const feed=params().get('feed')||'all',q=params().get('q')||'',d=state.enabled?await api('threads?'+new URLSearchParams({feed,q,page:params().get('page')||'0'})):{threads:[]};
 return `${state.member?'':`<div class="ui-page-head community-welcome"><h1>Follow the record together</h1><p class="ui-lede">Ask a careful question, share your reading and meet people exploring the public record.</p><div class="community-head-actions"><a class="ui-button" data-variant="primary" href="${link('signin')}">Join the community</a></div></div>`}${state.member?`<div class="community-page-heading"><div><h1>${feed==='saved'?'Saved discussions':feed==='following'?'People you follow':'Community discussions'}</h1><p>Questions, sources and conversations worth following.</p></div><a class="ui-button" data-variant="primary" href="${link('new-thread')}">Start a discussion</a></div>`:''}${tabs()}<div class="community-feed-layout"><section>${state.member?'':'<div class="community-page-heading"><div><h2>Community discussions</h2></div></div>'}${state.member?`<nav class="ui-tabs community-tabs" aria-label="Discussion feeds">${[['all','Latest'],['following','Following'],['saved','Saved']].map(([key,label])=>`<a href="${link('home','&feed='+key)}" ${feed===key?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`:''}<form class="community-search" data-form="discussion-search"><label class="visually-hidden" for="discussion-query">Search discussions</label><input id="discussion-query" class="ui-input" type="search" name="q" value="${esc(q)}" maxlength="120" placeholder="Search discussions"><button class="ui-button">Search</button>${q?`<a href="${link('home','&feed='+encodeURIComponent(feed))}">Clear</a>`:''}</form>${discussionGuide(!d.threads.length)}${d.threads.length?d.threads.map(t=>threadRow(t)).join(''):emptyState(q?'No discussions found':feed==='following'?'Your reading circle starts here':feed==='saved'?'Keep a conversation for later':'Start with a question',q?'Try a shorter phrase or look for a source in the public record.':feed==='following'?'Follow members to see their latest discussions here.':feed==='saved'?'Use Save on a discussion to find it here. Your saved discussions are private.':'Bring a source or a question for others to explore.',q?`<div class="community-actions"><a href="/community">Browse all discussions</a><a href="/ask?view=search&amp;q=${encodeURIComponent(q)}">Search the public record</a></div>`:feed==='following'?`<a href="${link('members')}">Find members</a>`:'')}${pageLinks('home',d.more,'&feed='+encodeURIComponent(feed)+'&q='+encodeURIComponent(q))}</section><aside class="community-sidebar">${state.member?`<section><h2>Your community</h2><a href="${link('members')}">Find people to follow</a><a href="${link('lists')}">Keep a reading list</a><a href="${link('tools')}">Connect your research tools</a></section>`:''}<section><h2>Start with a source</h2><p>Open a speech and choose “Discuss this record” at the end. The link comes with you.</p><a href="/ask?view=search">Find a record</a></section></aside></div>`;
}
async function memberPage(){
 const d=await api('members/'+encodeURIComponent(params().get('id')||'')),m=d.member,own=state.member?.id===m.id;
 return `<header class="community-profile-header">${avatar(m.name)}<div><h1>${esc(m.name)}</h1>${m.bio?`<p class="community-lede">${esc(m.bio)}</p>`:''}<p class="community-small">Joined ${date(m.joined_at)}</p><div class="community-profile-stats"><span><strong>${d.stats.discussions}</strong> ${d.stats.discussions===1?'discussion':'discussions'}</span><span><strong data-follower-count>${d.stats.followers}</strong> <span data-follower-label>${d.stats.followers===1?'follower':'followers'}</span></span><span><strong>${d.stats.following}</strong> following</span></div></div></header><div class="community-profile-actions">${state.member&&!own?`<button class="ui-button" data-variant="quiet" data-action="report-profile" data-id="${esc(m.id)}">Report profile</button>`:''}${own?`<a href="${link('account')}">Edit your profile</a>`:state.member?`${!d.relationship.blocked?followButton(m,!!d.relationship.following):''}${d.can_message?`<a class="ui-button" data-variant="primary" href="${link('messages',d.conversation_id?'&id='+encodeURIComponent(d.conversation_id):'&to='+encodeURIComponent(m.id))}">Message</a>`:'<span class="community-small">Messaging is unavailable for this member.</span>'}<button class="ui-button" data-variant="quiet" data-action="block" data-id="${esc(m.id)}" aria-pressed="${!!d.relationship.blocked}">${d.relationship.blocked?'Unblock':'Block member'}</button>`:`<a class="ui-button" href="${link('signin')}">Sign in to connect</a>`}</div>${tabs()}<div class="community-profile-content"><section><h2>Recent discussions</h2>${d.threads.map(t=>threadRow(t,3)).join('')||'<p class="community-small">No discussions to show.</p>'}</section><section><h2>Shared reading lists</h2>${d.lists.map(l=>`<article class="community-row"><h3><a href="${link('list','&id='+encodeURIComponent(l.id))}">${esc(l.title)}</a></h3><p>${esc(l.description)}</p></article>`).join('')||'<p class="community-small">No shared reading lists yet.</p>'}</section></div>`;
}
async function threadPage(){
 const focus=params().get('reply')||(/^#reply-[\w-]+$/.test(location.hash)?location.hash.slice(7):'');const d=await api('threads/'+encodeURIComponent(params().get('id')||'')+(focus?'?reply='+encodeURIComponent(focus):'')),t=d.thread;
 return `<div class="ui-page-head community-discussion-head"><h1 id="discussion-title">${esc(t.title)}</h1>${memberByline(t)}</div>${tabs()}<div class="community-discussion"><article class="community-opening" aria-labelledby="discussion-title"><div class="community-prose">${prose(t.body)}</div>${t.source_path?`<a class="community-source" href="${esc(t.source_path)}">Open the linked source <span aria-hidden="true">↗</span></a>`:''}<div class="community-discussion-actions">${threadSocial(t,true)}${contentActions(t,'thread')}</div></article><section class="community-replies" id="replies"><h2>${t.replies} ${t.replies===1?'reply':'replies'}</h2>${d.more_replies?'<p class="community-small">Showing the most recent replies, along with any reply linked from your email.</p>':''}${d.replies.map(r=>`<article class="community-reply" id="reply-${esc(r.id)}" tabindex="-1">${memberByline(r)}<div class="community-prose">${prose(r.body)}</div>${contentActions(r,'reply')}</article>`).join('')||'<p class="community-small">Be the first to add a source or another perspective.</p>'}</section>${state.member?`<form class="community-form community-reply-form" data-form="reply" data-id="${esc(t.id)}"><label class="ui-field">Add to the discussion<textarea name="body" required minlength="2" maxlength="3000" rows="4" class="ui-input" placeholder="Share a source, a question or a different reading…"></textarea></label><div class="community-composer-footer"><small>Keep it sourced and respectful.</small><button class="ui-button" data-variant="primary">Post reply</button></div></form>`:`<div class="community-join-prompt"><p>Have a source or another perspective?</p><a class="ui-button" href="${link('signin')}" data-variant="primary">Sign in to reply</a></div>`}</div>`;
}
async function membersPage(){
 const q=params().get('q')||'',following=params().get('following')==='true',d=await api('members?'+new URLSearchParams({q,following:String(following),page:params().get('page')||'0'}));
 return `<div class="community-page-heading"><div><h1>People in the community</h1><p>Find shared interests and follow the people behind the discussions.</p></div><a href="${link('member','&id='+encodeURIComponent(state.member.id))}">Your profile</a></div>${tabs()}<nav class="ui-tabs community-tabs" aria-label="Members"><a href="${link('members')}" ${!following?'aria-current="page"':''}>Discover</a><a href="${link('members','&following=true')}" ${following?'aria-current="page"':''}>Following</a></nav><form class="community-search" data-form="member-search"><label class="visually-hidden" for="member-query">Search members by name or interests</label><input class="ui-input" id="member-query" type="search" name="q" maxlength="120" value="${esc(q)}" placeholder="Search names or interests"><button class="ui-button">Search</button>${q?`<a href="${link('members',following?'&following=true':'')}">Clear</a>`:''}</form><div class="community-members">${d.members.map(m=>`<article class="community-member-card"><div class="community-member-identity">${avatar(m.name)}<h2><a href="${link('member','&id='+encodeURIComponent(m.id))}">${esc(m.name)}</a></h2></div><p>${esc(m.bio||'Exploring the public record with the OPAX community.')}</p><div>${followButton(m,!!m.following)}</div></article>`).join('')}</div>${!d.members.length?emptyState(q?'No members found':following?'Find your reading circle':'More people will join soon',q?'Try a different name or interest.':following?'Follow someone from their profile or a discussion.':'Members appear here after choosing a display name.',following?`<a href="${link('members')}">Discover members</a>`:''):''}${pageLinks('members',d.more,'&q='+encodeURIComponent(q)+'&following='+following)}`;
}
function conversationRow(c,selected){return `<a class="community-conversation-row ${c.unread?'is-unread':''}" href="${link('messages','&id='+encodeURIComponent(c.id))}" ${selected===c.id?'aria-current="page"':''}>${avatar(c.name)}<div><div class="community-conversation-name"><strong>${esc(c.name||(c.member_id===null?'Deleted account':'Community member'))}</strong>${badge(c.unread,'messages')}</div><p>${esc(c.preview)}</p><span class="community-small">${date(c.updated_at)}</span></div></a>`}
function messageBubble(m){const own=m.sender_id===state.member.id;return `<article class="community-bubble ${own?'is-own':''}" data-message-seq="${m.seq}" data-message-id="${esc(m.id)}" aria-label="${own?'You':'Member'} at ${esc(new Date(m.created_at*1000).toLocaleString('en-AU'))}"><div class="community-message-text">${m.hidden?'<em>Message removed</em>':esc(m.body)}</div><div class="community-bubble-meta"><time datetime="${new Date(m.created_at*1000).toISOString()}">${esc(sentAt(m.created_at))}</time>${!own&&!m.hidden?`<button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="report-message" data-id="${esc(m.id)}" aria-label="Report this message">Report</button>`:''}</div></article>`}
function messageComposer(key,recipient,conversation){const draft=messageDrafts.get(key)?.body||'';return `<form class="community-form community-message-form" data-form="message" data-draft="${esc(key)}" data-recipient="${esc(recipient)}" data-id="${esc(conversation||'')}"><label class="ui-field" for="message-body">Your message</label><textarea id="message-body" name="body" class="ui-input" rows="3" required maxlength="3000" placeholder="Write a message…" aria-describedby="message-help">${esc(draft)}</textarea><div class="community-composer-footer"><small id="message-help"><span id="message-length">${draft.length}</span>/3,000 · Ctrl/⌘ + Enter to send</small><button class="ui-button" data-variant="primary">Send message</button></div><p class="community-local-status" role="status" id="message-send-status"></p></form>`}
async function messagesPage(version=revision){
 const id=params().get('id'),to=params().get('to'),d=await api('conversations?page='+(params().get('page')||0));let detail='',peer=null;
 activeConversation=null;
 if(id){const data=await api('conversations/'+encodeURIComponent(id));peer=data.conversation.member;if(version===revision)activeConversation={id,last:data.messages.at(-1)?.seq||0,first:data.messages[0]?.seq||0};detail=`${data.more?`<button class="ui-button community-older" data-action="older-messages" data-id="${esc(id)}" data-before="${data.messages[0].seq}">Load earlier messages</button>`:''}<div class="community-message-log" id="message-log" role="log" aria-label="Messages with ${esc(peer.name)}" aria-live="polite" aria-relevant="additions">${data.messages.map(messageBubble).join('')}</div>${data.can_message?messageComposer(id,peer.id,id):'<p class="community-message-unavailable">You can read this conversation, but messaging is currently unavailable.</p>'}`}
 else if(to){const data=await api('members/'+encodeURIComponent(to));peer=data.member;if(version!==revision)return '';if(data.conversation_id){history.replaceState(null,'',link('messages','&id='+encodeURIComponent(data.conversation_id)));return messagesPage(version)}detail=`<div class="community-message-start"><h2>A conversation with ${esc(peer.name)}</h2><p>Start with what you have in common. A record, a question or a shared interest is a good place to begin.</p><p class="community-small">Messages are visible to you and the recipient. A reported message can be reviewed by moderators.</p></div>${data.can_message?messageComposer('to:'+to,to):'<p class="community-message-unavailable">This member is not accepting messages from you.</p>'}`}
 return `<div class="community-page-heading community-messages-heading ${peer?'is-reading':''}"><div><h1>Messages</h1><p>A place to compare notes, one to one.</p></div><div class="community-heading-actions"><a href="${link('members')}">New message</a><a href="${link('settings')}">Message settings</a></div></div>${tabs()}<div class="community-inbox ${peer?'has-conversation':''}"><aside class="community-conversations" aria-label="Your conversations"><div class="community-inbox-heading"><h2>Inbox</h2><button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="refresh-inbox">Refresh</button></div>${d.conversations.map(c=>conversationRow(c,id)).join('')||'<p class="community-inbox-empty">Your conversations will appear here.</p>'}${pageLinks('messages',d.more)}</aside><section class="community-conversation-panel" aria-label="${peer?'Conversation with '+esc(peer.name):'Select a conversation'}">${peer?`<header class="community-conversation-header"><a class="community-inbox-back" href="${link('messages')}">All messages</a><div>${avatar(peer.name)}${peer.id?`<a href="${link('member','&id='+encodeURIComponent(peer.id))}">${esc(peer.name)}</a>`:`<span>${esc(peer.name)}</span>`}</div>${peer.id?`<button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="block" data-id="${esc(peer.id)}" aria-pressed="false">Block</button>`:''}</header>${detail}`:emptyState('Make a connection','Choose a conversation, or find someone whose research interests you.',`<a href="${link('members')}">Find a member</a>`)}</section></div>`;
}
async function activityPage(){
 const before=params().get('before'),d=await api('notifications'+(before?'?before='+encodeURIComponent(before):''));
 return `<div class="community-page-heading"><div><h1>Activity</h1><p>Replies, likes and new followers.</p></div>${d.notifications.some(n=>!n.read_at)?`<button class="ui-button" data-action="read-activity" data-through="${d.notifications[0].id}">Mark as read</button>`:''}</div>${tabs()}<div class="community-activity-list">${d.notifications.map(n=>`<article class="community-activity ${!n.read_at?'is-unread':''}">${avatar(n.display_name)}<div><p><a href="${link('member','&id='+encodeURIComponent(n.actor_id))}">${esc(n.display_name||'Community member')}</a> ${n.kind==='follow'?'started following you.':n.kind==='like'?'liked your discussion.':'replied to your discussion.'}</p>${n.thread_id?`<a class="community-activity-title" href="${link('thread','&id='+encodeURIComponent(n.thread_id))}">${esc(n.title)}</a>`:''}<span class="community-small">${stamp(n.created_at)}${!n.read_at?' <span class="ui-status" data-tone="active">Unread</span>':''}</span></div></article>`).join('')||emptyState('You’re all caught up','When someone replies, likes your discussion or follows you, you’ll find it here.',`<a href="/community">Explore discussions</a>`)}</div><nav class="community-pagination" aria-label="Activity pages">${before?`<a href="${link('activity')}">Latest activity</a>`:''}${d.more?`<a href="${link('activity','&before='+d.notifications.at(-1).id)}">Older activity</a>`:''}</nav>`;
}
async function settingsPage(){
 const [d,b]=await Promise.all([api('preferences'),api('blocks')]);return `<div class="community-page-heading"><div><h1>Privacy & messages</h1><p>Choose who can contact you and which emails you receive.</p></div></div>${tabs()}${accountNav()}<div class="community-settings"><section><form class="community-form" data-form="preferences"><fieldset><legend>Who can send you messages?</legend>${[['everyone','Everyone in the community','Any signed-in member can start a conversation.'],['following','People you follow','Only members you follow can message you.'],['nobody','No one','Pause incoming messages, including existing conversations.']].map(([value,title,description])=>`<label class="community-radio"><input type="radio" name="message_policy" value="${value}" ${d.message_policy===value?'checked':''}><span><strong>${title}</strong><small>${description}</small></span></label>`).join('')}</fieldset><button class="ui-button" data-variant="primary">Save message settings</button></form><form class="community-form community-email-settings" id="email-notifications" data-form="email-preferences"><fieldset><legend>Email notifications</legend><label class="community-radio"><input type="checkbox" name="reply_email_notifications" ${d.reply_email_notifications?'checked':''}><span><strong>Replies to your discussions</strong><small>Email me when another member replies to a discussion I started.</small></span></label></fieldset><small>You can also unsubscribe from any reply email. Sign-in emails will still be sent when you request them.</small><button class="ui-button">Save email preferences</button></form></section><section><h2>Blocked members</h2><p>Blocking stops messages, removes your follow connections and hides each other’s discussions while signed in.</p>${b.members.map(m=>`<div class="community-blocked-member"><span>${esc(m.name||'Community member')}</span><button class="ui-button" data-ui-size="compact" data-action="block" data-id="${esc(m.id)}" aria-pressed="true">Unblock</button></div>`).join('')||'<p class="community-small">You haven’t blocked anyone.</p>'}<p class="community-small">Public discussions can still be read when signed out. <a href="${link('privacy')}">About your privacy</a></p></section></div>`;
}
async function markConversationRead(){
 if(document.hidden||!activeConversation?.last||!document.querySelector('#message-log'))return;
 const {id,last}=activeConversation;await api('conversations/'+encodeURIComponent(id)+'/read','POST',{through:last});
 if(activeConversation?.id===id){state.unread=(await api('status')).unread;updateNavigation();const row=document.querySelector('.community-conversation-row[aria-current="page"]');row?.classList.remove('is-unread');row?.querySelector('.community-count')?.remove()}
}
async function afterSocialRender(){
 document.querySelectorAll('.community-account-nav a').forEach(a=>{if(new URL(a.href).searchParams.get('view')===params().get('view'))a.setAttribute('aria-current','page')});
 const log=document.querySelector('#message-log');if(log){log.scrollTop=log.scrollHeight;await markConversationRead()}
 if(location.hash==='#replies')document.querySelector('#replies')?.scrollIntoView({block:'start'});
 if(/^#reply-[\w-]+$/.test(location.hash)){const reply=document.getElementById(location.hash.slice(1));reply?.classList.add('is-linked-reply');reply?.scrollIntoView({block:'start'});reply?.focus({preventScroll:true})}
 if(location.hash==='#email-notifications')document.getElementById('email-notifications')?.scrollIntoView({block:'start'});
}
async function pollCommunity(){
 if(polling||document.hidden||!state.member)return;polling=true;const started=revision;
 try{
  const status=await api('status');if(started!==revision)return;
  if(!status.member){state=status;activeConversation=null;messageDrafts.clear();updateNavigation();await render();return}
  state.unread=status.unread;updateNavigation();
  const current=activeConversation,log=document.querySelector('#message-log');
  if(!current||!log||params().get('view')!=='messages')return;
  const d=await api('conversations/'+encodeURIComponent(current.id)+'?after='+current.last);
  if(started!==revision||!log.isConnected)return;
  const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<80;
  for(const msg of d.messages){if(log.querySelector(`[data-message-seq="${msg.seq}"]`))continue;log.insertAdjacentHTML('beforeend',messageBubble(msg));current.last=Math.max(current.last,msg.seq)}
  if(atBottom)log.scrollTop=log.scrollHeight;
  if(!d.can_message&&document.querySelector('.community-message-form'))document.querySelector('.community-message-form').outerHTML='<p class="community-message-unavailable">Messaging is currently unavailable.</p>';
  if(atBottom)await markConversationRead();
 }catch(error){if(started===revision&&activeConversation&&[403,404].includes(error.status)){activeConversation=null;go('messages');notice('This conversation is no longer available.')}/* Temporary connection failures preserve the current conversation and draft. */}finally{polling=false}
}
setInterval(pollCommunity,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void pollCommunity()});
root.addEventListener('input',event=>{const form=event.target.closest('[data-form="message"]');if(!form)return;const body=form.elements.body.value;messageDrafts.set(form.dataset.draft,{body,client_id:crypto.randomUUID()});document.querySelector('#message-length').textContent=body.length});
root.addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)&&event.target.closest('[data-form="message"]')){event.preventDefault();event.target.closest('form').requestSubmit()}});

// Full API keys live only in this page's memory, never in URLs or browser storage.
const toolNames={claude:'Claude Code',codex:'Codex',cursor:'Cursor',other:'Other tools'};
const toolSetup={tool:'claude',key:null,keys:[],connections:[]};
const copyIcon='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
const setupDocs={claude:'https://code.claude.com/docs/en/mcp',codex:'https://developers.openai.com/codex/mcp',cursor:'https://cursor.com/docs/mcp'};
function setupConfig(key){
 const url=state.mcp_url;
 if(toolSetup.tool==='claude')return 'claude mcp add --scope user --transport http opax '+url+' --header "Authorization: Bearer '+key+'"';
 if(toolSetup.tool==='codex')return '[mcp_servers.opax]\nurl = '+JSON.stringify(url)+'\nhttp_headers = { Authorization = '+JSON.stringify('Bearer '+key)+' }';
 return JSON.stringify({mcpServers:{opax:{url,headers:{Authorization:'Bearer '+key}}}},null,2);
}
function setupCopyButton(kind,label,disabled=false){return `<button type="button" class="setup-copy ui-button" data-action="copy-setup" data-copy="${kind}" data-copy-label="${label}" ${disabled?'disabled':''}>${copyIcon}<span>${label}</span></button>`}
function setupInstructions(){
 if(!toolSetup.key)return '<p class="community-small setup-pending">Your setup instructions will appear here once you have an API key.</p>';
 const tool=toolSetup.tool;
 const instructions={
  claude:'Open your computer’s terminal. Copy and run this command to add OPAX to Claude Code.',
  codex:'Open <code>~/.codex/config.toml</code> on your computer and add this section. If it already has an OPAX section, replace that section only.',
  cursor:'Open <code>~/.cursor/mcp.json</code> on your computer. Add the settings below. If the file already has servers, add just the <code>opax</code> entry inside <code>mcpServers</code>.',
  other:'In your tool’s MCP settings, add a server named <strong>OPAX</strong>. Choose <strong>Streamable HTTP</strong> and paste this server URL.'
 };
 const finish={claude:'Restart Claude Code, then type /mcp to check that OPAX is connected.',codex:'Save the file and restart Codex. Type /mcp to check that OPAX is connected.',cursor:'Save the file, then check that OPAX is enabled in Cursor’s MCP settings.'};
 return `<p>${instructions[tool]}</p>${tool==='other'?`<div class="setup-field"><span class="setup-field-label">Server URL</span><div class="setup-copy-row"><code>${esc(state.mcp_url)}</code>${setupCopyButton('url','Copy URL')}</div></div><p>Choose <strong>Bearer token</strong> authentication and paste your API key from step 2.</p><details class="setup-help"><summary>My tool asks for a header instead</summary><p>Add a header named <code>Authorization</code>. Copy the value below; it includes the word <code>Bearer</code>.</p><div class="setup-copy-row"><code>Bearer opax_••••••••</code>${setupCopyButton('header','Copy header value')}</div></details><p class="community-small">Your tool needs to support remote MCP with an API key or custom headers.</p>`:`<div class="setup-code"><pre tabindex="0" aria-label="${tool==='claude'?'Setup command':'Setup settings'} preview, API key hidden"><code>${esc(setupConfig('YOUR_OPAX_API_KEY'))}</code></pre>${setupCopyButton('config',tool==='claude'?'Copy command with API key':'Copy settings with API key')}</div><p class="community-small">The copy button fills in your API key. Keep the copied ${tool==='claude'?'command':'settings'} private.</p><p>${finish[tool]}</p><details class="setup-help"><summary>Just need the server URL?</summary><div class="setup-copy-row"><code>${esc(state.mcp_url)}</code>${setupCopyButton('url','Copy URL')}</div></details>`}<div class="setup-try"><h3>Try asking your tool</h3><p>“Use OPAX to find records about housing affordability and link to the sources.”</p></div>${setupDocs[tool]?`<a class="community-small" href="${setupDocs[tool]}" target="_blank" rel="noopener noreferrer">${toolNames[tool]} setup guide <span aria-hidden="true">↗</span></a>`:''}`;
}
function setupKeyForm(){
 const active=toolSetup.keys.filter(k=>!k.revoked_at&&k.expires_at>Date.now()/1000).length;
 if(toolSetup.key)return `<div class="setup-key-ready"><h3 id="setup-key-ready" tabindex="-1">Your API key is ready</h3><p class="community-small">Copy it now. You won’t be able to see it again after leaving this page.</p><div class="setup-copy-row"><input id="setup-api-key" type="password" value="${esc(toolSetup.key.token)}" readonly aria-label="Your OPAX API key" autocomplete="off" spellcheck="false" class="ui-input">${setupCopyButton('key','Copy API key')}</div><button type="button" class="ui-button" data-action="show-key" aria-controls="setup-api-key" aria-pressed="false" data-variant="quiet">Show API key</button></div>`;
 return `${active<3?`<form class="community-form" data-form="key"><label class="ui-field">Name this connection <span class="setup-optional">(optional)</span><input name="name" maxlength="60" placeholder="${esc(toolNames[toolSetup.tool]==='Other tools'?'My AI tool':toolNames[toolSetup.tool])}" autocomplete="off" class="ui-input"></label><button class="ui-button" data-variant="primary">Create API key</button><small>Valid for 90 days. You can remove it at any time.</small></form>`:'<p>You have three active API keys. <a href="#setup-saved-keys" data-action="manage-keys">Remove an old key</a> to create another, or use a key you’ve already saved.</p>'}<details class="setup-help"><summary>I already have an API key</summary><form class="community-form" data-form="existing-key"><label class="ui-field">Paste your OPAX API key<input name="token" type="password" required maxlength="80" autocomplete="off" spellcheck="false" placeholder="opax_…" class="ui-input"></label><small>Use the full key you saved, not the shortened version in your key list.</small><button class="ui-button">Use this API key</button></form></details>`;
}
function setupSavedKeys(){return `<details class="setup-saved-keys" id="setup-saved-keys"><summary>Manage your API keys <span>(${toolSetup.keys.length})</span></summary><p class="community-small">Full keys are only shown when you create them. If you’ve lost one, remove it and create a replacement.</p><ul class="community-key-list">${toolSetup.keys.map(k=>`<li><div><strong>${esc(k.name)}</strong><p class="community-small">${esc(k.prefix)}… · ${k.revoked_at?'Removed':k.expires_at<Date.now()/1000?'Expired':'Expires '+date(k.expires_at)}</p></div>${!k.revoked_at&&k.expires_at>Date.now()/1000?`<button class="ui-button" data-action="revoke-key" data-id="${esc(k.id)}" aria-label="Remove API key for ${esc(k.name)}">Remove key</button>`:''}</li>`).join('')||'<li>No API keys yet.</li>'}</ul>${toolSetup.key?'<button type="button" class="ui-button" data-action="another-key">Set up another connection</button>':''}</details>`}
function setupConnections(){return `<details class="setup-saved-keys" id="setup-connections"${toolSetup.connections.length?' open':''}><summary>Apps you connected by signing in <span>(${toolSetup.connections.length})</span></summary><p class="community-small">These apps can read public records as you. They can’t see your account or post. Remove one and it stops working straight away.</p><ul class="community-key-list">${toolSetup.connections.map(c=>`<li><div><strong>${esc(c.name)}</strong><p class="community-small">Returns to ${esc(c.returns_to)} · Connected ${date(c.created_at)}${c.last_used_at?' · Last used '+date(c.last_used_at):''}</p></div><button class="ui-button" data-action="remove-connection" data-id="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">Remove</button></li>`).join('')||'<li>No apps connected by sign-in yet.</li>'}</ul></details>`}
function toolsPage(){return `<div class="ui-page-head"><h1>Use OPAX in your AI tool.</h1><p class="ui-lede">Connect once, then ask your tool to search the public record and show its sources.</p></div>${tabs()}${accountNav()}<div class="community-tools"><p>Most tools can connect without a key: add <code>${esc(state.mcp_url)}</code> with no sign-in, or <code>${esc(state.mcp_member_url||state.mcp_url+'/member')}</code> to sign in with this account for your own limit. <a href="/mcp">Setup for each tool</a>. An API key is the fallback for tools that only take a header.</p><ol class="setup-steps"><li><h2><span aria-hidden="true">1</span>Choose your tool</h2><fieldset class="setup-tool-picker"><legend class="visually-hidden">Choose your tool</legend>${Object.entries(toolNames).map(([value,label])=>`<label class="ui-chip"><input type="radio" name="setup-tool" value="${value}" ${toolSetup.tool===value?'checked':''}><span>${label}</span></label>`).join('')}</fieldset></li><li><h2><span aria-hidden="true">2</span>Get your API key</h2><div id="setup-key-area">${setupKeyForm()}</div></li><li><h2 id="setup-add-heading"><span aria-hidden="true">3</span>Add OPAX to ${toolSetup.tool==='other'?'your tool':toolNames[toolSetup.tool]}</h2><div id="setup-instructions">${setupInstructions()}</div></li></ol><p id="setup-copy-status" class="community-small" role="status" aria-live="polite"></p>${setupSavedKeys()}${setupConnections()}<p class="community-small setup-scope">Your API key lets your tool read public records. It can’t access your account or post to the community.</p></div>`}
function refreshSetup(){
 document.querySelector('#setup-key-area').innerHTML=setupKeyForm();
 document.querySelector('#setup-add-heading').innerHTML='<span aria-hidden="true">3</span>Add OPAX to '+(toolSetup.tool==='other'?'your tool':toolNames[toolSetup.tool]);
 document.querySelector('#setup-instructions').innerHTML=setupInstructions();
 document.querySelector('#setup-saved-keys').outerHTML=setupSavedKeys();
}
function showSetupKey(key){
 toolSetup.key=key;refreshSetup();
 const heading=document.querySelector('#setup-key-ready');
 heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
async function copySetup(button){
 const kind=button.dataset.copy,key=toolSetup.key?.token;
 if(kind!=='url'&&!key)return;
 const value=kind==='url'?state.mcp_url:kind==='key'?key:kind==='header'?'Bearer '+key:setupConfig(key);
 const status=document.querySelector('#setup-copy-status');
 try{
  await navigator.clipboard.writeText(value);
  document.querySelector('#setup-copy-fallback')?.remove();
  const label=button.querySelector('span'),original=button.dataset.copyLabel;
  label.textContent='Copied';setTimeout(()=>{if(label.isConnected)label.textContent=original},2200);
  status.textContent=kind==='key'?'API key copied.':kind==='url'?'Server URL copied.':kind==='header'?'Header value copied.':'Setup copied with your API key included.';
 }catch{
  // A selectable fallback also works in browsers that block clipboard access.
  let fallback=document.querySelector('#setup-copy-fallback');
  if(!fallback){fallback=document.createElement('textarea');fallback.id='setup-copy-fallback';fallback.className='setup-copy-fallback';fallback.readOnly=true;fallback.setAttribute('aria-label','Select and copy this value');button.closest('.setup-copy-row,.setup-code').after(fallback)}
  fallback.value=value;fallback.focus();fallback.select();
  status.textContent='Automatic copying was blocked. The value is selected: copy it using your browser or keyboard.';
 }
}
root.addEventListener('change',event=>{
 if(!event.target.matches('[name="setup-tool"]'))return;
 toolSetup.tool=event.target.value;
 const name=document.querySelector('[data-form="key"] input[name="name"]');
 if(name)name.placeholder=toolSetup.tool==='other'?'My AI tool':toolNames[toolSetup.tool];
 document.querySelector('#setup-add-heading').innerHTML='<span aria-hidden="true">3</span>Add OPAX to '+(toolSetup.tool==='other'?'your tool':toolNames[toolSetup.tool]);
 document.querySelector('#setup-instructions').innerHTML=setupInstructions();
 document.querySelector('#setup-copy-fallback')?.remove();
 document.querySelector('#setup-copy-status').textContent='';
});
window.addEventListener('pagehide',()=>{toolSetup.key=null;document.querySelectorAll('#setup-api-key,#setup-copy-fallback,[data-form="existing-key"] input').forEach(el=>{el.value='';el.removeAttribute('value')})});
window.addEventListener('pageshow',event=>{if(event.persisted&&params().get('view')==='tools')render()});

function addRecordForm(list,source){
 return `<section class="community-section"><h2>Add a record</h2>
 <p>${list.public?'<strong>Shared list.</strong> Anyone can read the title, link and note you add.':'<strong>Private list.</strong> Only you can see these records and notes.'}</p>
 <form class="community-form" data-form="add-item" data-id="${esc(list.id)}">
 <label class="ui-field">Title<input name="title" required maxlength="160" class="ui-input"></label>
 <label class="ui-field">OPAX link<input name="path" value="${esc(source)}" required placeholder="https://opax.com.au/doc/…" class="ui-input" inputmode="url" autocapitalize="none" spellcheck="false"></label>
 <label class="ui-field">Your note<textarea name="note" maxlength="1000" class="ui-input"></textarea></label>
 <button class="ui-button" data-variant="primary">Save to ${list.public?'shared':'private'} list</button>
 </form></section>`;
}
function listPage({list:l,items}){
 const own=state.member?.id===l.member_id,source=own?recordSource():'';
 const existing=source&&items.find(item=>item.path===source);
 // A repeated path updates the saved note. Show its current contents instead of a blank save form.
 const records=existing?[existing,...items.filter(item=>item!==existing)]:items;
 const form=existing?`<section class="community-section"><h2>Already saved to this list</h2><p>We’ve put the record first below. Your title and note are unchanged.</p><a href="${link('list','&id='+encodeURIComponent(l.id))}">Return to the full list to add another record</a></section>`:own?addRecordForm(l,source):'';
 return `<div class="ui-page-head community-list-head"><h1>${esc(l.title)}</h1><p class="ui-page-meta">${l.public?'Shared reading list':'Private reading list'} · ${esc(l.display_name||'Community member')}</p>${l.description?`<p class="ui-lede">${esc(l.description)}</p>`:''}</div>
 ${tabs()}${state.member?accountNav():''}${source?form:''}
 <section class="community-section"><h2>Saved records</h2>${records.map(i=>`<article class="community-row"><h3><a href="${esc(i.path)}">${esc(i.title)}</a></h3><p>${esc(i.note)}</p>${own?`<button class="ui-button" data-ui-size="compact" data-variant="quiet" data-action="remove-item" data-id="${esc(i.id)}">Remove from list</button>`:''}</article>`).join('')||'<p>No records saved yet.</p>'}</section>
 ${source?'':form}${own?`<section class="community-section"><h2>List settings</h2>${listForm(l)}<button class="ui-button" data-action="delete-list" data-id="${esc(l.id)}" data-variant="danger">Delete this list</button></section>`:''}`;
}
function readingListsPage(lists){
 const source=recordSource();
 return `<div class="ui-page-head"><h1>Your reading lists</h1>
 <p class="ui-lede">${source?`Choose a list or start one, then review <a href="${esc(source)}">this record</a> before saving.`:'Keep a trail through the record, for yourself or to share.'}</p></div>
 ${tabs()}${accountNav()}<div class="community-columns">
 <section><h2>${source?'Choose a list':'Saved lists'}</h2>
 ${lists.map(l=>`<article class="community-row"><h3><a href="${link('list','&id='+encodeURIComponent(l.id)+sourceQuery(source))}">${esc(l.title)}<span class="visually-hidden"> (${l.public?'shared':'private'})</span></a></h3><p class="community-meta">${l.public?'Shared':'Private'} · ${l.count} saved ${l.count===1?'record':'records'}</p><p>${esc(l.description)}</p></article>`).join('')||'<p>No reading lists yet. Start with a topic you are following.</p>'}</section>
 <section class="community-side"><h2>Start a reading list</h2>${listForm()}</section></div>`;
}
async function render(){const version=++revision,view=params().get('view')||'home';activeConversation=null;updateNavigation();if(view!=='tools'||!state.member)toolSetup.key=null;root.setAttribute('aria-busy','true');try{
 if(view==='signin'&&state.member&&!signInToken&&resumeConnect())return;
 if(view==='signin'){root.innerHTML=state.member&&!signInToken?'<div class="ui-page-head"><h1>You’re signed in.</h1><p class="ui-lede">Continue to your account or explore the community.</p></div>'+tabs()+accountNav():signin(signInToken?savedDestination():null);return}
 if(view==='guidelines'){root.innerHTML=`<div class="ui-page-head"><h1>Follow the evidence. Make room for each other.</h1><p class="ui-lede">This community helps people understand the public record.</p></div>${tabs()}<section class="community-section"><h2>Bring a source</h2><p>Link to the record you are discussing. Distinguish what it says from your interpretation, and be open to corrections.</p><h2>Discuss ideas with care</h2><p>There is no tolerance for objectionable content or abusive users. No harassment, threats, discrimination, personal information about others, spam or unsupported accusations. A recorded connection is not proof of influence or wrongdoing.</p><h2>Keep it useful</h2><p>Discussions and reading lists are written by members. They are separate from OPAX’s source records. Moderators can remove content that breaks these guidelines.</p><h2>Flag a concern</h2><p>Use Report on a discussion, reply or received message to send a concern to moderators. Reporting a message shares only that message with moderators. You can also block a member from their profile or conversation. You can remove your own discussions and replies.</p></section><a href="/community">Back to the community</a>`;return}
 // Sent sign-in emails and the voice panel still link here (see the hand-over at the end of this file).
 if(view==='privacy'){location.replace('/privacy'+location.hash);return}
 if(view==='home'){const html=await homePage();if(version===revision)root.innerHTML=html;return}
 if(view==='member'){const html=await memberPage();if(version===revision)root.innerHTML=html;return}
 if(view==='thread'){const html=await threadPage();if(version===revision)root.innerHTML=html;return}
 if(view==='list'){const d=await api('lists/'+encodeURIComponent(params().get('id')||''));if(version!==revision)return;root.innerHTML=listPage(d);return}
 if(!state.member&&state.can_delete_account&&view==='account'){root.innerHTML='<div class="ui-page-head"><h1>Your account</h1></div>'+tabs()+'<p>Your account is restricted. You can still permanently delete your own account with a fresh emailed code.</p><a class="ui-button" data-variant="danger" href="'+link('delete-account')+'">Delete your account</a>';return}
 if(!state.member&&!(state.can_delete_account&&view==='delete-account')){root.innerHTML=signin(signInDestination());return}
 if(['members','messages','activity','settings'].includes(view)){const html=await ({members:membersPage,messages:messagesPage,activity:activityPage,settings:settingsPage}[view])(version);if(version===revision)root.innerHTML=html;return}
 if(view==='delete-account'){root.innerHTML=`<div class="ui-page-head"><h1>Delete your account</h1></div>${tabs()}${accountNav()}<p>This permanently deletes your profile, saved chats, reading lists, discussions, replies and sent messages, and signs you out on every device. Your research tool keys stop working immediately.</p><p>Other members keep their own messages and replies. Discussions with their replies become empty stubs. End any voice call before continuing.</p><p>Voice usage rows keep their charges and call slots after losing their account link. A provider conversation reference is cleared one day after the stored closure time, on the next housekeeping run. This does not itself delete the provider’s copy of a conversation.</p><p>Deletion completes when you submit a valid code. It cannot be undone.</p><form class="community-form" data-form="deletion-code"><button class="ui-button" type="submit">${deletionChallenge?'Send a new deletion code':'Email me a deletion code'}</button></form>${deletionChallenge?`<form class="community-form" data-form="delete-account"><div class="ui-field"><label for="deletion-code">Deletion code (required)</label><input class="ui-input" id="deletion-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" minlength="8" maxlength="8" required aria-describedby="deletion-code-hint deletion-code-error"><p class="ui-hint" id="deletion-code-hint">Enter the eight-digit code from your new email. It expires in 15 minutes.</p><p class="ui-error" id="deletion-code-error" role="alert"></p></div><button class="ui-button" data-variant="danger" type="submit">Permanently delete my account</button></form>`:''}<p id="deletion-status" role="status" aria-live="polite"></p><a href="${link('account')}">Cancel and return to account</a>`;return}
 if(view==='account'){root.innerHTML=`<div class="ui-page-head"><h1>Your account</h1><p class="ui-page-meta">${esc(state.member.email)}</p></div>${tabs()}${accountNav()}<section class="community-section"><div class="community-section-head"><h2>Your public profile</h2><a href="${link('member','&id='+state.member.id)}">View your public profile</a></div><form class="community-form" data-form="profile"><label class="ui-field">Display name<input name="name" autocomplete="nickname" value="${esc(state.member.has_display_name===false?'':state.member.name)}" required minlength="2" maxlength="60" class="ui-input"></label><label class="ui-field">A little about your interests<textarea name="bio" maxlength="280" class="ui-input">${esc(state.member.bio)}</textarea></label><small>Your email stays private. Your display name and bio are public.</small><button class="ui-button" data-variant="primary">Save profile</button></form></section><section class="community-section"><div class="community-actions"><button class="ui-button" data-action="logout">Sign out</button><button class="ui-button" data-variant="quiet" data-action="logout-all">Sign out on all devices</button><a class="ui-button" data-variant="danger" href="${link('delete-account')}">Delete your account</a>${state.member.role==='moderator'?`<a href="${link('moderation')}">Moderation reports</a>`:''}</div></section>`;return}
 if(view==='lists'){const d=await api('lists');if(version!==revision)return;root.innerHTML=readingListsPage(d.lists);return}
 if(view==='new-thread'&&state.member.has_display_name===false){
  root.innerHTML=`<div class="ui-page-head"><h1>Choose a public display name</h1><p class="ui-lede">Your name will appear on discussions and replies. Your email stays private.</p></div>${tabs()}
  <form class="community-form" data-form="discussion-profile">
   ${recordSource()?`<p>We’ll keep <a href="${esc(recordSource())}">your selected record</a> linked when you start writing.</p>`:''}
   <label class="ui-field">Display name<input class="ui-input" name="name" autocomplete="nickname" required minlength="2" maxlength="60"></label>
   <button class="ui-button" data-variant="primary">Save name and continue</button>
  </form>`;return;
 }
 if(view==='new-thread'){root.innerHTML=`<div class="ui-page-head"><h1>Start a discussion</h1><p class="ui-lede">Your discussion, source link and display name will be public. <a href="${link('guidelines')}">Read the community guidelines</a>.</p></div>${tabs()}<form class="community-form" data-form="thread"><label class="ui-field">What would you like to discuss?<input name="title" required minlength="5" maxlength="140" class="ui-input"></label><label class="ui-field">Your opening note<textarea name="body" required minlength="10" maxlength="5000" class="ui-input"></textarea></label><label class="ui-field">Link to a topic, publication or speech (optional)<input name="source_path" value="${esc(recordSource())}" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="Paste an OPAX link" aria-describedby="discussion-source-help" class="ui-input"></label><small id="discussion-source-help">${recordSource()?'We added the record link. You can change or remove it.':'Paste a link to a speech, report, bill or grant. You can also choose “Discuss this record” at the end of a speech.'}</small><small>Keep it sourced, respectful and open to correction.</small><button class="ui-button" data-variant="primary">Start discussion</button></form>`;return}
 if(view==='tools'){const [d,c]=await Promise.all([api('keys'),api('connections').catch(()=>({connections:[]}))]);if(version!==revision)return;toolSetup.keys=d.keys;toolSetup.connections=c.connections;root.innerHTML=toolsPage();return}
 if(view==='moderation'){
  if(state.member.role!=='moderator'){root.innerHTML=`<div class="ui-page-head"><h1>Moderation reports</h1></div>${tabs()}${errorState('Only moderators can review reports.',false)}`;return}
  const d=await api('reports');if(version!==revision)return;root.innerHTML=`<div class="ui-page-head"><h1>Community reports.</h1></div>${tabs()}${d.reports.map(r=>`<article class="community-row"><h3>${esc(r.reason)}</h3><p class="community-body">${esc(r.body)}</p><p class="community-small">${r.hidden?'Already removed':'Awaiting review'}</p>${r.kind==='profile'?`<a href="${link('member','&id='+encodeURIComponent(r.target_id.slice(7)))}">Review profile</a>`:!r.hidden?`<button class="ui-button" data-action="remove-content" data-kind="${r.kind}" data-id="${r.target_id}" data-variant="danger">Remove content</button>`:''}</article>`).join('')||'<p>No reports to review.</p>'}`;return}
 root.innerHTML='<div class="ui-page-head"><h1>This page is unavailable.</h1></div>'+tabs()+'<a href="/community">Return to the community</a>';
 }catch(e){if(version===revision){root.innerHTML=`<div class="ui-page-head"><h1>${titles[view]||'Community'}</h1></div>${tabs()}${errorState(e.message,![403,404].includes(e.status))}`}}finally{if(version===revision){root.removeAttribute('aria-busy');void afterSocialRender().catch(()=>{})}}}
function contentActions(item,kind){return state.member?`<div class="community-inline-actions"><button data-action="report" data-id="${item.id}" class="ui-button" data-ui-size="compact" data-variant="quiet">Report</button>${state.member.id===item.member_id||state.member.role==='moderator'?`<button data-action="remove-content" data-kind="${kind}" data-id="${item.id}" class="ui-button" data-ui-size="compact" data-variant="quiet">Remove</button>`:''}</div>`:''}
function listForm(l){return `<form class="community-form" data-form="${l?'edit-list':'list'}" ${l?`data-id="${l.id}"`:''}><label class="ui-field">Title<input name="title" required minlength="2" maxlength="120" value="${esc(l?.title||'')}" class="ui-input"></label><label class="ui-field">Description<textarea name="description" maxlength="500" class="ui-input">${esc(l?.description||'')}</textarea></label><label class="check-label ui-choice"><input type="checkbox" name="public" ${l?.public?'checked':''}>Make this list public</label><small>Anyone can read a shared list and all its notes on your community profile. Only you can see a private list.</small><button class="ui-button"${l?'':' data-variant="primary"'}>${l?'Save settings':'Create list'}</button></form>`}
function normalisePath(value){if(!value)return '';const url=new URL(value,location.origin);if(url.origin!==location.origin&&url.origin!=='https://opax.com.au')throw new Error('Use an OPAX link.');return url.pathname+url.search+url.hash}
root.addEventListener('submit',async event=>{event.preventDefault();const form=event.target;if(!(form instanceof HTMLFormElement))return;const button=form.querySelector('button');if(!button||button.disabled)return;const stopLoading=loadingButton(button,form.dataset.form);const d=Object.fromEntries(new FormData(form));try{switch(form.dataset.form){
case 'discussion-search':go('home','&feed='+encodeURIComponent(params().get('feed')||'all')+'&q='+encodeURIComponent(d.q));break;
case 'member-search':go('members','&following='+(params().get('following')||'false')+'&q='+encodeURIComponent(d.q));break;
case 'preferences':await api('preferences','PATCH',d);notice('Message settings saved.');break;
case 'email-preferences':await api('preferences','PATCH',{reply_email_notifications:form.elements.reply_email_notifications.checked});notice('Email preferences saved.');break;
case 'message':{
 const key=form.dataset.draft,draft=messageDrafts.get(key)||{body:d.body,client_id:crypto.randomUUID()};messageDrafts.set(key,draft);
 const status=document.querySelector('#message-send-status');if(status)status.textContent='Sending…';form.elements.body.readOnly=true;
 const r=await api(form.dataset.id?'conversations/'+form.dataset.id+'/messages':'conversations','POST',{body:d.body,recipient_id:form.dataset.recipient,client_id:draft.client_id});
 messageDrafts.delete(key);message.textContent='';if(form.isConnected){if(params().get('id')===r.id){await render();document.querySelector('#message-body')?.focus({preventScroll:true})}else go('messages','&id='+r.id)}break;
}
case 'deletion-code':{const r=await api('account/deletion-code','POST',{});deletionChallenge=r.challenge_id;await render();document.querySelector('#deletion-status').textContent=r.message;document.querySelector('#deletion-code')?.focus();break;}
case 'delete-account':{await api('account/delete','POST',{challenge_id:deletionChallenge,code:d.code});deletionChallenge=null;messageDrafts.clear();toolSetup.key=null;toolSetup.keys=[];localStorage.removeItem('opax-chats');state={enabled:true,member:null,unread:{}};go('signin');notice('Your account and authored content have been deleted. You are signed out on every device.');break;}
case 'signin':{
 const destination=signInDestination();
 await api('auth/request','POST',{email:d.email});
 rememberDestination(destination);
 notice('Check your email. Your sign-in link expires in 15 minutes.');break;
}
case 'consume':{
 await api('auth/consume','POST',{token:signInToken});signInToken=null;await refresh();
 const destination=savedDestination();rememberDestination(null);
 if(resumeConnect())break;
 if(destination&&state.member)go(destination.view,sourceQuery(destination.source)+(destination.email?'#email-notifications':''));
 else go('account');
 break;
}
case 'discussion-profile':{
 await api('profile','PATCH',{name:d.name,bio:state.member.bio||''});
 await refresh();
 if(!form.isConnected)break;
 await render();notice('Display name saved. You can now write your discussion.');
 break;
}
case 'profile':await api('profile','PATCH',d);await refresh();notice('Your profile is saved.');break;
case 'thread':{const r=await api('threads','POST',{...d,source_path:normalisePath(d.source_path)});go('thread','&id='+r.id);break}
case 'reply':await api('threads/'+form.dataset.id,'POST',d);await render();notice('Your reply is posted.');break;
case 'list':{const r=await api('lists','POST',{...d,public:form.elements.public.checked});go('list','&id='+encodeURIComponent(r.id)+sourceQuery(recordSource()));break}
case 'edit-list':await api('lists/'+form.dataset.id,'PATCH',{...d,public:form.elements.public.checked});await render();notice('List settings saved.');break;
case 'add-item':{
 await api('lists/'+form.dataset.id+'/items','POST',{...d,path:normalisePath(d.path)});
 if(!form.isConnected)break;
 if(recordSource())history.replaceState(null,'',link('list','&id='+encodeURIComponent(form.dataset.id)));
 await render();notice('Saved to your list.');break;
}
case 'key':{
 const name=d.name.trim()||(toolSetup.tool==='other'?'My AI tool':toolNames[toolSetup.tool]);
 if(name.length<2)throw new Error('Use at least two characters for the connection name.');
 const started=revision,r=await api('keys','POST',{name});
 if(started!==revision||!form.isConnected)return;
 toolSetup.keys.unshift({id:r.id,name,prefix:r.token.slice(0,12),expires_at:r.expires_at});
 showSetupKey(r);break;
}
case 'existing-key':{const token=d.token.trim();if(!/^opax_[A-Za-z0-9_-]{43}$/.test(token))throw new Error('Paste the full OPAX API key you saved. It starts with opax_.');showSetupKey({token});break;}
}}catch(e){if(form.dataset.form==='message'){message.textContent='';const status=form.querySelector('#message-send-status');if(status)status.textContent=e.message}else if(form.dataset.form==='delete-account'){form.elements.code.setAttribute('aria-invalid','true');form.querySelector('#deletion-code-error').textContent=e.message;form.elements.code.focus()}else notice(e.message)}finally{if(form.dataset.form==='message'&&form.isConnected)form.elements.body.readOnly=false;stopLoading()}});
root.addEventListener('click',async event=>{const button=event.target.closest('[data-action]');if(!button)return;if(button.dataset.action==='manage-keys'){event.preventDefault();const keys=document.querySelector('#setup-saved-keys');keys.open=true;keys.querySelector('summary').focus();return}button.disabled=true;try{switch(button.dataset.action){
case 'copy-setup':await copySetup(button);break;
case 'show-key':{const field=document.querySelector('#setup-api-key'),show=field.type==='password';field.type=show?'text':'password';button.textContent=show?'Hide API key':'Show API key';button.setAttribute('aria-pressed',String(show));break}
case 'another-key':toolSetup.key=null;refreshSetup();document.querySelector('#setup-key-area input')?.focus();break;
case 'follow':{const active=button.getAttribute('aria-pressed')==='true';await api('members/'+button.dataset.id+'/follow',active?'DELETE':'PUT');button.setAttribute('aria-pressed',String(!active));button.textContent=active?'Follow':'Following';button.setAttribute('aria-label',(active?'Follow':'Unfollow')+' '+button.dataset.name);const count=document.querySelector('[data-follower-count]');if(count){const total=Math.max(0,Number(count.textContent)+(active?-1:1));count.textContent=total;document.querySelector('[data-follower-label]').textContent=total===1?'follower':'followers'}break}
case 'like':case 'save':{const action=button.dataset.action,active=button.getAttribute('aria-pressed')==='true',r=await api('threads/'+button.dataset.id+'/'+action,active?'DELETE':'PUT');button.setAttribute('aria-pressed',String(!active));if(action==='like'){button.innerHTML=icon('like')+'<span>'+r.likes+'</span><span class="community-action-label">'+(r.likes===1?'like':'likes')+'</span>';button.setAttribute('aria-label',(!active?'Unlike':'Like')+' discussion')}else button.innerHTML=icon('save')+'<span>'+(!active?'Saved':'Save')+'</span>';break}
case 'block':{const active=button.getAttribute('aria-pressed')==='true';if(!active&&!confirm('Block this member? This stops messages, removes your follow connections and hides discussions while signed in. You can unblock them in Privacy & messages.'))break;await api('members/'+button.dataset.id+'/block',active?'DELETE':'PUT');await refresh();if(params().get('view')==='messages')go('messages');else await render();notice(active?'Member unblocked.':'Member blocked.');break}
case 'read-activity':await api('notifications/read','POST',{through:Number(button.dataset.through)});await refresh();await render();break;
case 'refresh-inbox':await refresh();await render();break;
case 'share-thread':{const url=location.origin+link('thread','&id='+encodeURIComponent(button.dataset.id));try{await navigator.clipboard.writeText(url);button.innerHTML=icon('share')+'Link copied'}catch{notice('Copy this discussion link: '+url)}break}
case 'older-messages':{const log=document.querySelector('#message-log'),oldHeight=log.scrollHeight,d=await api('conversations/'+button.dataset.id+'?before='+button.dataset.before);log.insertAdjacentHTML('afterbegin',d.messages.map(messageBubble).join(''));log.scrollTop+=log.scrollHeight-oldHeight;if(d.more)button.dataset.before=d.messages[0].seq;else button.remove();break}
case 'report-message':{const reason=prompt('What should a moderator review? Only this message and your reason will be shared with moderators.');if(reason){await api('messages/'+button.dataset.id+'/report','POST',{reason});notice('Message reported to moderators. You can also block this member.')}break}
case 'logout':case 'logout-all':deletionChallenge=null;messageDrafts.clear();await api('auth/logout','POST',{everywhere:button.dataset.action==='logout-all'});await refresh();go('signin');break;
case 'remove-content':if(confirm('Remove this '+button.dataset.kind+' from the community?')){await api((button.dataset.kind==='thread'?'threads/':button.dataset.kind==='message'?'messages/':'replies/')+button.dataset.id,'DELETE');if(button.dataset.kind==='thread'&&params().get('view')!=='moderation')go('home');else await render()}break;
case 'report-profile':{const reason=prompt('What should a moderator review?');if(reason){await api('members/'+encodeURIComponent(button.dataset.id)+'/report','POST',{reason});notice('Your report has been sent to moderators.')}break}
case 'report':{const reason=prompt('What should a moderator review?');if(reason){await api('reports','POST',{target:button.dataset.id,reason});notice('Your report has been sent to moderators.')}break}
case 'remove-item':await api('items/'+button.dataset.id,'DELETE');await render();break;
case 'delete-list':if(confirm('Delete this reading list and its saved links?')){await api('lists/'+button.dataset.id,'DELETE');go('lists')}break;
case 'retry':if('enabled' in state)await render();else await boot();(root.querySelector('[data-action="retry"]')||document.querySelector('#community-main')).focus({preventScroll:true});break;
case 'remove-connection':await api('connections/'+button.dataset.id,'DELETE');await render();notice('App removed. It can no longer use OPAX as you.');break;
case 'revoke-key':await api('keys/'+button.dataset.id,'DELETE');if(toolSetup.key?.id===button.dataset.id||!toolSetup.key?.id)toolSetup.key=null;await render();document.querySelector('#setup-saved-keys').open=true;notice('API key removed. Tools using it can no longer connect.');break;
}}catch(e){notice(e.message)}finally{if(button.isConnected)button.disabled=false}});
document.addEventListener('click',event=>{const a=event.target.closest('a');if(!a||a.target||a.hasAttribute('download')||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;const url=new URL(a.href,location.href);if(url.origin!==location.origin||url.pathname!=='/community'||url.hash&&url.hash!=='#replies')return;event.preventDefault();history.pushState(null,'',url.pathname+url.search+url.hash);message.textContent='';void render();document.querySelector('#community-main').focus({preventScroll:true});window.scrollTo(0,0)});
// The site masthead, drawer and quick search behave as on every other page (navigation.js, quick-search.js).
const siteHeader=document.querySelector('.site-header');
if(siteHeader)new ResizeObserver(()=>document.documentElement.style.setProperty('--header-h',siteHeader.offsetHeight+'px')).observe(siteHeader);
try{
 await import(document.getElementById('community-site-navigation').src);
 const navDrawer=OpaxNavigation.mountDrawer();OpaxNavigation.mountDesktop();
 for(const a of document.querySelectorAll('.site-header a[href="/community"],#nav-drawer a[href="/community"]'))a.setAttribute('aria-current','page');
 const searchHref=q=>'/ask?'+new URLSearchParams({view:'search',q}),suggest=OpaxQuickSearch.suggestions,navigate=href=>location.assign(href);
 const headerSearch=OpaxQuickSearch.header;
 OpaxQuickSearch.attach(document.getElementById('mast-q'),document.getElementById('mast-sugg'),{idPrefix:'ms',source:suggest,navigate,searchHref,beforeGo:()=>headerSearch.close()});
 OpaxQuickSearch.attach(document.getElementById('drawer-q'),document.getElementById('drawer-sugg'),{idPrefix:'ds',source:suggest,navigate,searchHref,beforeGo:()=>navDrawer.close()});
}catch{/* The masthead's links still work without its menus; the community does not depend on them. */}
window.addEventListener('popstate',render);
window.addEventListener('hashchange',()=>{const token=new URLSearchParams(location.hash.slice(1)).get('token');if(token){signInToken=token;history.replaceState(null,'','/community?view=signin');render()}});
// The full policy lives at /privacy; hand over before any account request, so the link works while the service is down.
if(params().get('view')==='privacy')location.replace('/privacy'+location.hash);
else await boot();
async function boot(){try{await refresh();await render();if(!state.enabled)notice('The community is being prepared. Please check back soon.')}catch{root.innerHTML='<div class="ui-page-head"><h1>Community</h1></div>'+tabs()+errorState('The community could not load just now.')}}
