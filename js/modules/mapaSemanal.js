window.MapaSemanal=(()=>{
    const S=window.MapaSemanalStorage;
    const el=id=>document.getElementById("mps-"+id);
    const node=(tag,texto,classe)=>{
        const e=document.createElement(tag);if(texto!=null)e.textContent=texto;if(classe)e.className=classe;return e;
    };
    const botao=(texto,fn,classe)=>{
        const b=node("button",texto,classe);b.type="button";b.addEventListener("click",fn);return b;
    };
    function icone(nome,tamanho=16){
        const img=node("img");
        img.src=`assets/icons/${nome}.svg`;
        img.alt="";
        img.width=tamanho;
        img.height=tamanho;
        return img;
    }
    const escapar=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    let ativo=false,semana=S.calendario(new Date(),true),rows=[],ativos=[],token=0;
    const marcadores=new Map();
    let marcadorAtivo=null,retornoFoco=null;
    const mapaPagina=document.getElementById("mapa");
    function aviso(texto,tipo="info"){el("aviso").textContent=texto;el("aviso").dataset.tipo=tipo;}
    function atualizarAcesso(){el("gerenciar").hidden=!S.podeEditar();}
    function contexto(){return {contrato:Mapa.contratoAtivo,...semana};}
    function selecionarMarcador(nome){
        marcadorAtivo?.classList.remove("mps-marcador-selecionado");
        marcadorAtivo=marcadores.get(nome)?.getElement?.()??null;
        marcadorAtivo?.classList.add("mps-marcador-selecionado");
    }
    function mostrarResumo(restaurarFoco=false){
        selecionarMarcador(null);
        el("detalhe").hidden=true;
        el("detalhe-itens").replaceChildren();
        el("resumo").hidden=!ativo;
        if(restaurarFoco){
            const destino=retornoFoco?.isConnected?retornoFoco:el("resumo-controle");
            destino.focus();
        }
        retornoFoco=null;
    }
    function conferirDiario(){
        if(MapaPainel.salvandoAnotacao||MapaPainel.temAnotacaoPendente?.()){
            aviso("Conclua a verificação das anotações do mapa diário antes de alternar.","erro");return false;
        }
        const alterado=[...document.querySelectorAll("#mapa-painel .mapa-anotacao-lider textarea")]
            .some(i=>i.value!==i.defaultValue);
        return !alterado||window.confirm("Há anotações do líder não salvas no mapa diário. Deseja descartá-las e abrir a prévia?");
    }
    function mudarModo(modo){
        if(modo&&!ativo&&!conferirDiario())return;
        if(Mapa.selecaoLocalizacao)return;
        if(modo&&!ativo)semana=S.calendario(new Date(),true);
        ativo=modo;token++;rows=[];ativos=[];
        mapaPagina.classList.toggle("mps-ativo",ativo);
        el("proxima").setAttribute("aria-pressed",String(ativo));
        el("diario").hidden=!ativo;el("filtros").hidden=!ativo;
        mostrarResumo();
        marcadores.clear();
        el("semana").value=S.valorSemana(semana);
        Mapa.fecharPainel();aviso("");
        if(ativo)void renderizar();else{
            Mapa.iniciarLegenda();document.querySelectorAll("#mapa-legenda button").forEach(b=>b.disabled=false);
            Mapa.renderFrentes();
        }
    }
    async function renderizar(){
        if(!ativo||Mapa.selecaoLocalizacao)return;
        const n=++token,c=Mapa.contratoAtivo,s={...semana};
        mostrarResumo();
        marcadores.clear();
        Mapa.markersLayer?.clearLayers();Mapa.fecharPainel();rows=[];ativos=[];
        const lista=el("resumo-itens");
        lista.setAttribute("aria-busy","true");
        el("contagem").textContent="";
        lista.replaceChildren(node("p","Carregando programação…","mps-estado"));
        el("periodo").textContent=S.periodo(s.ano,s.semana);
        el("resumo-subtitulo").textContent=S.valorSemana(s)===S.valorSemana(S.calendario(new Date(),true))?"Próxima semana":"Semana selecionada";
        aviso("Carregando programação publicada…");
        try{
            const [r,a]=await Promise.all([S.listar(c,s),S.ativos(c)]);
            if(n!==token||!ativo||Mapa.selecaoLocalizacao)return;
            rows=r;ativos=a;
            desenhar();
            aviso("");
        }catch(e){
            if(n!==token||!ativo)return;
            lista.replaceChildren(node("p","A programação está indisponível. Use “Atualizar programação” para tentar de novo.","mps-estado"));
            aviso(S.erro(e),"erro");
        }finally{
            if(n===token)lista.setAttribute("aria-busy","false");
        }
    }
    function grupos(){
        const resultado=new Map();
        rows.forEach(r=>{
            const nome=r.dados.ativo;
            if(!resultado.has(nome))resultado.set(nome,[]);
            resultado.get(nome).push(r);
        });
        return resultado;
    }
    function localizacao(nome,janelas){
        for(const janela of janelas){
            const {latitude,longitude}=janela.dados;
            const p=validarCoordenadasOM(latitude,longitude);
            if(p.valida&&!p.vazia)return {lat:p.lat,lng:p.lng};
        }
        const c=Dashboard.contratos[Mapa.contratoAtivo];
        for(const aba of c?.abas??[])for(const lider of aba.atividades??[])for(const om of lider.oms??[]){
            if(om.frente!==nome)continue;
            const p=validarCoordenadasOM(om.latitude,om.longitude);
            if(p.valida&&!p.vazia)return {lat:p.lat,lng:p.lng};
        }
        const a=ativos.find(x=>x.ativo===nome);
        const p=validarCoordenadasOM(a?.lat,a?.lng);
        return p.valida&&!p.vazia?{lat:p.lat,lng:p.lng}:null;
    }
    function desenhar(){
        el("resumo-itens").replaceChildren();
        const porAtivo=grupos(),contagem=porAtivo.size;
        let pinos=0;
        for(const [nome,janelas]of porAtivo){
            const grupo=node("section",null,"mps-ativo-item"),coord=localizacao(nome,janelas);
            const titulo=node("h3");
            titulo.append(icone("manutecao"),node("span",nome));
            grupo.append(titulo);
            if(!coord)grupo.append(node("p","Sem localização cadastrada","mps-sem-coordenada"));
            janelas.forEach((r,i)=>{
                const b=botao("",()=>abrir(nome,r.id,b),"mps-janela-resumo");
                b.setAttribute("aria-label",`${nome} · Janela ${i+1}, ${S.janela(r.dados)}, duração ${S.duracao(r.dados)}`);
                const textos=node("span");
                textos.append(node("strong",`Janela ${i+1}`),node("span",S.janela(r.dados),"mps-janela-periodo"));
                b.append(textos,node("strong",S.duracao(r.dados),"mps-duracao"));grupo.append(b);
            });
            el("resumo-itens").append(grupo);
            if(!coord||!Mapa.markersLayer)continue;
            const icon=L.divIcon({className:"mapa-marker-divicon mps-marker",
                html:`<div class="mapa-marker-wrap"><div class="mapa-marker status-planejada"></div>
                  <div class="mapa-marker-label"><span class="mapa-marker-tag status-planejada">Programação semanal</span><strong>${escapar(nome)}</strong></div></div>`,
                iconSize:[34,34],iconAnchor:[17,34]});
            const m=L.marker([coord.lat,coord.lng],{icon,title:nome,alt:`Ativo programado: ${nome}`});
            m.on("click",()=>abrir(nome,null,m.getElement?.()));
            m.addTo(Mapa.markersLayer);
            marcadores.set(nome,m);
            pinos++;
        }
        if(!contagem)el("resumo-itens").append(node("p","Nenhum ativo programado para a semana selecionada.","mps-estado"));
        const legenda=document.getElementById("mapa-legenda");
        legenda.querySelectorAll("button").forEach(b=>b.disabled=true);
        Mapa.atualizarLegenda([...Array(contagem)].map(()=>({status:"planejada"})));
        el("contagem").textContent=`${contagem} ${contagem===1?"ativo":"ativos"} · ${pinos} ${pinos===1?"localizado":"localizados"}`;
    }
    function detalheJanela(janela,numero){
        const dados=janela.dados;
        const sec=node("section",null,"mps-detalhe-janela");
        const card=node("div",null,"mps-janela-dados");
        const legenda=node("p",null,"mps-janela-legenda");
        legenda.append(icone("calendario"),node("span","Janela de parada"));
        const periodo=node("div");
        periodo.append(node("h3",`Janela ${numero}`,"mps-janela-nome"),node("span",S.janela(dados),"mps-janela-periodo"));
        periodo.firstChild.classList.remove("mps-janela-legenda");
        periodo.firstChild.classList.add("mps-janela-nome");
        const duracao=node("div",null,"mps-duracao");
        duracao.append(node("small","Duração"),node("strong",S.duracao(dados)));
        card.append(legenda,periodo,duracao);
        if(dados.observacoes)card.append(node("p",dados.observacoes,"mps-janela-notas"));
        sec.append(card);
        const titulo=node("h4",null,"mps-oms-titulo");
        titulo.append(icone("oms"),node("span",`OMs programadas (${dados.atividades.length})`));
        sec.append(titulo);
        if(!dados.atividades.length){
            sec.append(node("p","Nenhuma atividade cadastrada nesta janela.","mps-estado"));
            return sec;
        }
        const lista=node("ul",null,"mps-oms");
        for(const a of dados.atividades){
            const item=node("li",null,"mps-om");
            const figura=node("span",null,"mps-icone");
            figura.append(icone("oms",20));
            const textos=node("div");
            const horario=node("time",S.dataHora(a.data,a.hora));
            horario.dateTime=a.hora?`${a.data}T${a.hora}`:a.data;
            textos.append(node("strong",`OM ${a.om}`),node("p",a.descricao),horario);
            item.append(figura,textos);
            lista.append(item);
        }
        sec.append(lista);
        return sec;
    }
    function abrir(nome,janelaId=null,origem=null){
        if(!ativo)return;
        const itens=rows.filter(r=>r.dados.ativo===nome);
        if(!itens.length)return;
        const painel=el("detalhe");
        const titulo=el("detalhe-titulo");
        retornoFoco=origem;
        titulo.textContent=nome;
        el("detalhe-contexto").textContent=`${Mapa.contratoAtivo.replace("os","OS ")} · Prévia semanal`;
        const ordenados=janelaId?[...itens.filter(r=>r.id===janelaId),...itens.filter(r=>r.id!==janelaId)]:itens;
        el("detalhe-itens").replaceChildren(...ordenados.map(r=>detalheJanela(r,itens.indexOf(r)+1)));
        el("resumo").hidden=true;
        painel.hidden=false;
        painel.scrollTop=0;
        selecionarMarcador(nome);
        titulo.focus({preventScroll:true});
        if(window.matchMedia("(max-width: 999px)").matches){
            const reduzido=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            painel.scrollIntoView({block:"start",behavior:reduzido?"instant":"smooth"});
        }
    }
    el("detalhe-voltar").addEventListener("click",()=>mostrarResumo(true));
    el("detalhe").addEventListener("keydown",evento=>{
        if(evento.key!=="Escape")return;
        evento.preventDefault();
        mostrarResumo(true);
    });
    el("proxima").addEventListener("click",()=>mudarModo(true));
    el("diario").addEventListener("click",()=>mudarModo(false));
    el("semana").value=S.valorSemana(semana);
    el("semana").addEventListener("change",()=>{
        try{semana=S.lerSemana(el("semana").value);void renderizar();}
        catch(e){el("semana").value=S.valorSemana(semana);aviso(e.message,"erro");}
    });
    el("atual").addEventListener("click",()=>{semana=S.calendario();el("semana").value=S.valorSemana(semana);void renderizar();});
    el("atualizar").addEventListener("click",()=>{if(ativo)void renderizar();});
    document.addEventListener("plamont:auth-alterado",()=>{
        atualizarAcesso();if(ativo)void renderizar();
    });
    atualizarAcesso();
    return Object.freeze({get ativo(){return ativo;},contexto,renderizar,mudarModo,atualizarAcesso,abrir});
})();
