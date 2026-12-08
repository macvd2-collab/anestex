/* Anestex: rede primeiro para o app, cache para abrir sem internet. */
var CACHE = 'anestex-v22';
var INDEX = new URL('./index.html', self.registration.scope).href;
var ROOT = self.registration.scope;
var ASSETS = [INDEX,'./manifest.webmanifest','./icon.svg',
              './icon-180.png','./icon-192.png','./icon-512.png'];
var NET_TIMEOUT = 4000;

function isAppHTML(response){
  return response.ok && !response.redirected &&
    (response.headers.get('content-type')||'').toLowerCase().includes('text/html');
}

self.addEventListener('install', function(e){
  e.waitUntil((async function(){
    var cache=await caches.open(CACHE);
    await cache.addAll(ASSETS.map(function(url){ return new Request(url,{cache:'no-store'}); }));
    if(!isAppHTML(await cache.match(INDEX))) throw new Error('Cópia offline do Anestex inválida.');
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function(e){
  e.waitUntil((async function(){
    var keys=await caches.keys();
    await Promise.all(keys.filter(function(key){ return key.startsWith('anestex-v') && key!==CACHE; })
      .map(function(key){ return caches.delete(key); }));
    await self.clients.claim();
  })());
});

async function fromNetwork(request){
  var controller=new AbortController();
  var timer=setTimeout(function(){ controller.abort(); }, NET_TIMEOUT);
  try{
    var response=await fetch(request,{cache:'no-store',signal:controller.signal});
    if(isAppHTML(response)) return response;
  }catch(e){
    // A navegação usa a cópia local quando a rede falha.
  }finally{
    clearTimeout(timer);
  }
}

async function fromCache(request){
  try{
    var cache=await caches.open(CACHE);
    return await cache.match(request);
  }catch(e){
    // O armazenamento pode estar indisponível.
  }
}

self.addEventListener('fetch', function(e){
  var req=e.request;
  if(req.method!=='GET') return;

  var url=new URL(req.url);
  url.search='';
  if(req.mode==='navigate' && (url.href===ROOT || url.href===INDEX)){
    var network=fromNetwork(req);
    e.waitUntil(network.then(async function(response){
      if(!response) return;
      try{
        var copy=response.clone();
        var cache=await caches.open(CACHE);
        await cache.put(INDEX,copy);
      }catch(e){}
    }));
    e.respondWith(network.then(async function(response){
      return response || await fromCache(INDEX) || new Response(
        'Anestex indisponível e sem cópia local. Conecte-se à internet e tente novamente.',
        {status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}}
      );
    }));
    return;
  }

  if(req.mode!=='navigate' && ASSETS.some(function(asset){
    return new URL(asset,ROOT).href===req.url;
  })){
    e.respondWith(fromCache(req).then(function(hit){ return hit || fetch(req); }));
  }
});
