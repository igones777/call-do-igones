import{b as u,$ as i,q as s,u as p,w as v,i as c,e as m,f as h,R as f,a as t,c as b,r as g}from"./ui-DQ4apYbr.js";u();const d=i("#cartao");function l(a){history.replaceState(null,"",location.pathname),d.innerHTML=`
    <div class="estado">
      <div class="icGrande ok">${c("check",38)}</div>
      <h1>E-mail confirmado!</h1>
      <p>${a?"<b>"+m(a)+"</b> foi verificado. ":""}Sua conta está ativa. Abrindo o app…</p>
      <div class="acoes"><a class="btn cheio grande" href="app.html">Entrar no CALL DO IGONES</a></div>
    </div>`,setTimeout(()=>h("app.html"),2500)}function n(a){history.replaceState(null,"",location.pathname),d.innerHTML=`
    <div class="estado">
      <div class="icGrande erro">${c("x",36)}</div>
      <h1>Não deu para confirmar</h1>
      <p>${m(a)}</p>
      <form id="form" novalidate>
        <div class="mensagem" id="msg" hidden role="alert"></div>
        <label class="campo" style="text-align:left"><span>Seu e-mail</span>
          <div class="entrada">${c("email",18)}<input id="email" type="email" autocomplete="email" placeholder="voce@email.com"></div></label>
        <div class="acoes">
          <button class="btn cheio" id="botao" type="submit">Enviar um novo link</button>
          <a class="btn sec cheio" href="entrar.html">Ir para o login</a>
        </div>
      </form>
    </div>`,i("#form").addEventListener("submit",o=>{o.preventDefault();const e=i("#email").value.trim();if(!f.email.test(e))return t(i("#msg"),"Digite um e-mail válido.");b(i("#botao"),async()=>{try{await g(e),t(i("#msg"),"Novo link enviado! Confira sua caixa de entrada.","ok")}catch(r){t(i("#msg"),r.message)}})})}(async()=>{const a=s("token_hash"),o=new URLSearchParams(location.hash.slice(1)).get("error_description")||s("error_description");try{if(a){const r=await p(a,s("type")||"email");return l(r&&r.email)}if(o)return n(o.includes("expired")||o.includes("invalid")?"Este link expirou ou já foi usado. Peça um novo abaixo.":o);const e=await v();if(e)return l(e.email);n("Link de confirmação inválido ou incompleto. Peça um novo abaixo.")}catch(e){n(e.message)}})();
