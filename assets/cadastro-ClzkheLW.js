import{b as g,l as h,g as C,$ as a,v as p,h as b,n as k,R as N,j as x,a as t,c as f,k as L,i as y,e as R,o as l,r as A}from"./ui-CjYnAKBJ.js";import{r as E}from"./protecao-DwPaO-r4.js";g();h();C(a("#senha"),a("#forca"));E();const d=a("#msg"),e=a("#dicaNick"),v=e.textContent;let u,c=0;a("#nick").addEventListener("input",()=>{const i=a("#nick").value.trim();if(clearTimeout(u),a("#campoNick").classList.remove("invalido"),!i){e.textContent=v,e.className="dicaCampo";return}const n=p(i);if(n){e.textContent=n,e.className="dicaCampo ruim";return}if(!b){e.textContent="Formato válido.",e.className="dicaCampo";return}e.textContent="Verificando disponibilidade…",e.className="dicaCampo verificando";const s=++c;u=setTimeout(async()=>{try{const o=await k(i);if(s!==c)return;e.textContent=o?"@"+i+" está disponível!":"@"+i+" já está em uso.",e.className="dicaCampo "+(o?"ok":"ruim"),a("#campoNick").classList.toggle("invalido",!o)}catch{s===c&&(e.textContent=v,e.className="dicaCampo")}},400)});a("#form").addEventListener("submit",i=>{i.preventDefault();const n=a("#nick").value.trim(),s=a("#email").value.trim(),o=a("#senha").value,m=p(n)||!N.email.test(s)&&"Digite um e-mail válido."||x(o)||o!==a("#confirmar").value&&"As senhas não são iguais.";if(m)return t(d,m);f(a("#botao"),async()=>{try{const r=await L({nick:n,email:s,senha:o,nome:a("#nome").value});S(r.email)}catch(r){t(d,r.message)}})});function S(i){a("#cartao").innerHTML=`
    <div class="estado">
      <div class="icGrande">${y("email",34)}</div>
      <h1>Confirme seu e-mail</h1>
      <p>Enviamos um link de confirmação para <b>${R(i)}</b>.<br>Abra o e-mail e clique em <b>Confirmar e-mail</b> para ativar sua conta.</p>
      <div class="mensagem" id="msg2" hidden role="alert"></div>
      <div class="acoes">
        <button class="btn sec cheio" id="reenviar">Reenviar e-mail</button>
        <a class="btn cheio" href="entrar.html?email=${encodeURIComponent(i)}">Ir para o login</a>
      </div>
      <p class="rodapeEstado">Não chegou? Veja a pasta de spam. Se este e-mail já tinha conta, nenhum link novo é enviado: faça login ou recupere a senha.</p>
    </div>`;const n=a("#reenviar");l(n,60),n.addEventListener("click",()=>f(n,async()=>{try{await A(i),t(a("#msg2"),"Link reenviado! Confira sua caixa de entrada.","ok")}catch(s){t(a("#msg2"),s.message)}finally{setTimeout(()=>l(n,60),0)}}))}
