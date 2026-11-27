-- Atualização incremental da Prévia Semanal já instalada. Executar como postgres.
-- Aceita ativo digitado e coordenadas opcionais por janela. Não atualiza registros.
do $mps_ativo_mapa$
begin
    if current_user <> 'postgres' then
        raise exception 'Execute como postgres.';
    end if;
    if not exists (
        select 1 from pg_catalog.pg_proc
        where oid = to_regprocedure('public.mps_validar_v1(jsonb,text)')
          and proowner = 'postgres'::regrole
          and prorettype = 'void'::regtype
          and proconfig = array['search_path=""']
          and not prosecdef
    ) or to_regprocedure('public.mps_gravar_v1(text,text,uuid,integer,jsonb,uuid)') is null then
        raise exception 'Instale a Prévia Semanal V1 antes desta atualização.';
    end if;

    execute $mps_ddl$
create or replace function public.mps_validar_v1(d jsonb,c text) returns void
language plpgsql set search_path='' as $$
declare
    a jsonb;v text;inicio timestamp;fim timestamp;ano int;semana int;
    chave text;data_v date;hora_v time;
begin
    if d is null or jsonb_typeof(d)<>'object' or pg_column_size(d)>2097152
       or exists(select 1 from jsonb_object_keys(d)k where k not in
         ('ano','semana','ativo','inicio_data','inicio_hora','fim_data','fim_hora','observacoes','atividades','latitude','longitude')) then
       raise exception using errcode='22023',message='Documento inválido. Limite técnico de 2 MiB; campos externos não permitidos.';
    end if;
    if jsonb_typeof(d->'ano') is distinct from 'number' or jsonb_typeof(d->'semana') is distinct from 'number'
       or (d->>'ano')::numeric<>trunc((d->>'ano')::numeric) or (d->>'semana')::numeric<>trunc((d->>'semana')::numeric)
       or (d->>'ano')::numeric not between 2000 and 2100 then
        raise exception using errcode='22023',message='Ano ou semana inválidos.';
    end if;
    ano:=(d->>'ano')::int;semana:=(d->>'semana')::int;
    if semana not between 1 and extract(week from make_date(ano,12,28))::int then
        raise exception using errcode='22023',message='Semana inválida.';
    end if;
    if jsonb_typeof(d->'ativo') is distinct from 'string'
        or length(d->>'ativo') not between 1 and 300
        or d->>'ativo' <> btrim(d->>'ativo')
        or d->>'ativo' ~ '[[:cntrl:]]' then
        raise exception using errcode='22023',message='Informe um ativo com até 300 caracteres em uma linha.';
    end if;
    if d->>'latitude' is not null or d->>'longitude' is not null then
        if jsonb_typeof(d->'latitude') is distinct from 'number'
            or jsonb_typeof(d->'longitude') is distinct from 'number' then
            raise exception using errcode='22023',message='Marque latitude e longitude válidas no mapa.';
        end if;
        if abs((d->>'latitude')::numeric)>90 or abs((d->>'longitude')::numeric)>180 then
            raise exception using errcode='22023',message='Coordenadas fora dos limites do mapa.';
        end if;
    end if;
    foreach chave in array array['inicio_data','fim_data','inicio_hora','fim_hora','observacoes'] loop
        if d?chave and jsonb_typeof(d->chave) not in ('null','string') then
            raise exception using errcode='22023',message='Formato inválido: '||chave;
        end if;
        v:=d->>chave;
        if v is null then continue; end if;
        if chave in ('inicio_data','fim_data') then
            if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception using errcode='22023',message='Data inválida.'; end if;
            data_v:=v::date;
        elsif chave in ('inicio_hora','fim_hora') then
            if v !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception using errcode='22023',message='Hora inválida.'; end if;
            hora_v:=v::time;
        end if;
    end loop;
    if d->>'inicio_data' is not null and d->>'inicio_hora' is not null
       then inicio:=(d->>'inicio_data')::date+(d->>'inicio_hora')::time; end if;
    if d->>'fim_data' is not null and d->>'fim_hora' is not null
       then fim:=(d->>'fim_data')::date+(d->>'fim_hora')::time; end if;
    if (inicio is not null and fim is not null and fim<=inicio)
       or (d->>'inicio_data' is not null and d->>'fim_data' is not null and (d->>'fim_data')::date<(d->>'inicio_data')::date) then
        raise exception using errcode='22023',message='Término deve ser posterior ao início.';
    end if;
    if jsonb_typeof(d->'atividades') is distinct from 'array' then
        raise exception using errcode='22023',message='Lista de atividades inválida.';
    end if;
    for a in select value from jsonb_array_elements(d->'atividades') loop
        if jsonb_typeof(a)<>'object' or exists(select 1 from jsonb_object_keys(a)k where k not in ('id','om','descricao','data','hora'))
           or jsonb_typeof(a->'id') is distinct from 'string'
           or jsonb_typeof(a->'om') is distinct from 'string' or nullif(btrim(a->>'om'),'') is null
           or jsonb_typeof(a->'descricao') is distinct from 'string' or nullif(btrim(a->>'descricao'),'') is null
           or jsonb_typeof(a->'data') is distinct from 'string' or a->>'data' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
            raise exception using errcode='22023',message='Preencha OM, descrição e data da atividade.';
        end if;
        perform (a->>'id')::uuid;
        data_v:=(a->>'data')::date;
        if a?'hora' and (jsonb_typeof(a->'hora') not in ('string','null')
            or (a->>'hora' is not null and a->>'hora' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')) then
            raise exception using errcode='22023',message='Hora programada inválida.';
        end if;
    end loop;
    if exists(select 1 from jsonb_array_elements(d->'atividades') item group by item->>'id' having count(*)>1) then
        raise exception using errcode='22023',message='Identificador de atividade repetido.';
    end if;
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then
    raise exception using errcode='22023',message='Data, horário, número ou identificador inválido.';
end $$;
    $mps_ddl$;
    notify pgrst,'reload schema';
end;
$mps_ativo_mapa$;
