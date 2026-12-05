import{b as m,$ as e,R as d,a as s,c as t,z as c,i as l,e as v,o}from"./ui-DQ4apYbr.js";m();const n=e("#msg");e("#form").addEventListener("submit",i=>{i.preventDefault();const a=e("#email").value.trim();if(!d.email.test(a))return s(n,"Digite um e-mail válido.");t(e("#botao"),async()=>{try{await c(a),u(a)}catch(r){s(n,r.message)}})});function u(i){e("#cartao").innerHTML=`
    <div class="estado">
      <div class="icGrande">${l("email",34)}</div>
      <h1>Confira seu e-mail</h1>
      <p>Se existir uma conta com <b>${v(i)}</b>, você vai receber um link para criar uma nova senha. O link vale por 1 hora.</p>
      <div class="mensagem" id="msg2" hidden role="alert"></div>
      <div class="acoes">
        <button class="btn sec cheio" id="denovo">Enviar de novo</button>
        <a class="btn cheio" href="entrar.html">Voltar para o login</a>
      </div>
    </div>`;const a=e("#denovo");o(a,60),a.addEventListener("click",()=>t(a,async()=>{try{await c(i),s(e("#msg2"),"Link reenviado.","ok")}catch(r){s(e("#msg2"),r.message)}finally{setTimeout(()=>o(a,60),0)}}))}
