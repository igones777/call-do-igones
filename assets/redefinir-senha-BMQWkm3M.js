import{b as m,$ as a,q as h,B as p,w as u,i as r,l as v,g as f,j as b,a as t,c as g,C as w,d as y,f as k,e as S}from"./ui-aqQpvyr8.js";const c=new URLSearchParams(location.hash.slice(1));m();const i=a("#cartao");function n(e){history.replaceState(null,"",location.pathname),i.innerHTML=`
    <div class="estado">
      <div class="icGrande erro">${r("x",36)}</div>
      <h1>Link inválido</h1>
      <p>${S(e)}</p>
      <div class="acoes">
        <a class="btn cheio" href="esqueci-senha.html">Pedir um novo link</a>
        <a class="btn sec cheio" href="entrar.html">Voltar para o login</a>
      </div>
    </div>`}function l(){history.replaceState(null,"",location.pathname),i.innerHTML=`
    <h1>Criar nova senha</h1>
    <p class="sub">Escolha uma senha forte que você não use em outros sites.</p>
    <div class="mensagem" id="msg" hidden role="alert"></div>
    <form id="form" novalidate>
      <label class="campo"><span>Nova senha <em>*</em></span>
        <div class="entrada comOlho">${r("cadeado",18)}
          <input id="senha" type="password" autocomplete="new-password" placeholder="Mínimo de 8, com letras e números">
          <button type="button" class="olho" data-mostrar="senha"></button></div>
        <div class="forca" id="forca"><div class="barras"><i></i><i></i><i></i></div><span></span></div>
      </label>
      <label class="campo"><span>Confirmar nova senha <em>*</em></span>
        <div class="entrada">${r("cadeado",18)}<input id="confirmar" type="password" autocomplete="new-password" placeholder="Digite de novo"></div>
      </label>
      <button class="btn cheio grande" id="botao" type="submit">Salvar nova senha</button>
    </form>`,v(i),f(a("#senha"),a("#forca")),a("#form").addEventListener("submit",e=>{e.preventDefault();const s=a("#senha").value,o=b(s)||s!==a("#confirmar").value&&"As senhas não são iguais.";if(o)return t(a("#msg"),o);g(a("#botao"),async()=>{try{await w(s),await y("local"),k("entrar.html?aviso=senhaTrocada")}catch(d){t(a("#msg"),d.message)}})})}(async()=>{const e=h("token_hash"),s=c.get("error_description");try{if(e)return await p(e),l();if(s)return n("Este link expirou ou já foi usado. Peça um novo.");if(c.get("type")==="recovery"&&await u())return l();n("Abra esta página pelo link que enviamos para o seu e-mail.")}catch(o){n(o.message)}})();
