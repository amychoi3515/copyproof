fetch('/data').then(response=>response.json()).then(data=>{
  document.querySelector('#root').innerHTML='<h1 id="title"></h1><p class="hidden">Hidden approval</p><a href="/register">Register</a>';
  document.querySelector('#title').textContent=data.title;
  document.documentElement.lang='fr-CA';
});
