-- PIEZARIO · esquema
--
-- Reglas generales
--   · Todo tiene RLS: cada quien ve lo suyo, y de una competencia solo sus dos jugadores.
--   · Las competencias no se escriben desde el navegador: solo mediante funciones,
--     así el código, el cupo de dos, el reloj y el ganador los decide el servidor.
--   · El estado de una competencia se deduce de sus fechas; vence sola, sin tareas programadas.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists privado; -- no expuesto en la API

/* ============ 1. CUENTA ============ */

create table public.paises (
  codigo  text primary key check (codigo ~ '^[A-Z]{2}$'),          -- MX; de aquí sale la bandera
  nombre  text not null,
  prefijo text not null check (prefijo ~ '^\+[0-9]{1,4}$')         -- +52
);

-- Lo que un rival puede ver.
create table public.perfiles (
  id        uuid primary key references auth.users (id) on delete cascade,
  nombre    text not null check (char_length(btrim(nombre)) between 2 and 60),
  pais      text not null references public.paises (codigo),
  creado_en timestamptz not null default now()
);
create index perfiles_pais_idx on public.perfiles (pais);

-- Lo que solo ve su dueño. El correo ya vive en auth.users y no se duplica.
create table public.contactos (
  perfil_id uuid primary key references public.perfiles (id) on delete cascade,
  telefono  text not null check (telefono ~ '^\+[1-9][0-9]{6,14}$') -- formato internacional
);

-- Solo Gmail y una cuenta por buzón: Gmail ignora los puntos y lo que va tras un "+",
-- así que ana.paz+x@gmail.com y anapaz@gmail.com son la misma persona.
create table privado.correos (
  buzon      text primary key,
  usuario_id uuid not null unique references auth.users (id) on delete cascade
);
alter table privado.correos enable row level security;

create function privado.cuidar_correo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare correo text := lower(btrim(coalesce(new.email, '')));
begin
  if correo !~ '^[a-z0-9.]+(\+[^@ ]*)?@gmail\.com$' then raise exception 'solo_gmail' using errcode = 'check_violation'; end if;
  insert into privado.correos (buzon, usuario_id) values (replace(split_part(split_part(correo, '@', 1), '+', 1), '.', ''), new.id)
  on conflict (usuario_id) do update set buzon = excluded.buzon;
  return new;
end $$;
create trigger cuidar_correo after insert or update of email on auth.users for each row execute function privado.cuidar_correo();

/* ============ 2. IMÁGENES ============ */

-- Catálogo y fotos propias juntas, para que favoritos, partidas y competencias apunten a un solo lugar.
create table public.imagenes (
  id          uuid primary key default gen_random_uuid(),
  clave       text unique,                                          -- 'fiordo'; solo catálogo
  perfil_id   uuid references public.perfiles (id) on delete cascade, -- dueño; solo fotos propias
  titulo      text not null check (char_length(titulo) between 1 and 60),
  tema        text,
  ruta        text not null unique,                                 -- archivo en Storage
  ancho       integer not null check (ancho between 100 and 4000),
  alto        integer not null check (alto between 100 and 4000),
  creada_en   timestamptz not null default now(),
  retirada_en timestamptz,                                          -- oculta sin romper el historial
  constraint catalogo_o_propia check ((clave is null) <> (perfil_id is null))
);
create index imagenes_perfil_idx on public.imagenes (perfil_id, creada_en desc) where perfil_id is not null;

/* ============ 3. MIS ROMPECABEZAS ============ */

-- A medias: una por imagen, para seguir en otro dispositivo. Se borra al terminar.
create table public.partidas (
  perfil_id      uuid not null references public.perfiles (id) on delete cascade,
  imagen_id      uuid not null references public.imagenes (id) on delete cascade,
  cols           smallint not null check (cols between 2 and 40),
  filas          smallint not null check (filas between 2 and 40),
  giro           boolean not null default false,
  colocadas      smallint not null default 0 check (colocadas >= 0),
  estado         jsonb not null check (pg_column_size(estado) < 200000),
  ms             integer not null default 0 check (ms >= 0),
  actualizada_en timestamptz not null default now(),
  primary key (perfil_id, imagen_id)
);
create index partidas_imagen_idx on public.partidas (imagen_id);

/* ============ 4. COMPETENCIAS ============ */

create table public.competencias (
  id           bigint generated always as identity primary key,
  codigo       text not null check (codigo ~ '^[A-HJ-NP-Z]{2}[0-9]{3}$'), -- sin I ni O: se confunden con 1 y 0
  imagen_id    uuid references public.imagenes (id) on delete set null,
  cols         smallint not null check (cols between 2 and 40),
  filas        smallint not null check (filas between 2 and 40),
  giro         boolean not null default false,
  semilla      integer not null,                                    -- mismo corte y mismo revoltijo para los dos
  creada_en    timestamptz not null default now(),
  vence_en     timestamptz not null default now() + interval '1 day',
  inicia_en    timestamptz,                                         -- se fija al entrar el segundo
  terminada_en timestamptz,
  ganador      smallint check (ganador in (1, 2)),
  revancha_de  bigint unique references public.competencias (id) on delete set null,
  check (vence_en > creada_en),
  -- Dos competencias con el mismo código no pueden coincidir en el tiempo.
  constraint codigo_unico_mientras_vigente
    exclude using gist (codigo with =, tstzrange(creada_en, vence_en) with &&)
);
create index competencias_imagen_idx on public.competencias (imagen_id);

-- La llave (competencia, asiento 1 o 2) hace imposible un tercer jugador.
create table public.competidores (
  competencia_id bigint not null references public.competencias (id) on delete cascade,
  asiento        smallint not null check (asiento in (1, 2)),
  perfil_id      uuid references public.perfiles (id) on delete set null, -- nulo = cuenta eliminada
  unido_en       timestamptz not null default now(),
  colocadas      smallint not null default 0 check (colocadas >= 0), -- para ver el avance del rival
  duracion_ms    integer check (duracion_ms > 0),
  terminado_en   timestamptz,
  rendido_en     timestamptz,
  primary key (competencia_id, asiento),
  unique (competencia_id, perfil_id)
);
create index competidores_perfil_idx on public.competidores (perfil_id, competencia_id);

/* ============ 3b. ARMADOS (historial) ============ */

create table public.armados (
  id             bigint generated always as identity primary key,
  perfil_id      uuid not null references public.perfiles (id) on delete cascade,
  imagen_id      uuid references public.imagenes (id) on delete set null,
  competencia_id bigint references public.competencias (id) on delete set null,
  titulo         text not null,                                     -- copia, por si la foto se borra
  cols           smallint not null check (cols between 2 and 40),
  filas          smallint not null check (filas between 2 and 40),
  piezas         integer generated always as (cols::integer * filas) stored,
  giro           boolean not null default false,
  duracion_ms    integer not null check (duracion_ms > 0),
  calificacion   smallint check (calificacion between 1 and 5),
  terminado_en   timestamptz not null default now(),
  unique (perfil_id, competencia_id)
);
create index armados_perfil_idx on public.armados (perfil_id, terminado_en desc);
create index armados_imagen_idx on public.armados (imagen_id);
create index armados_competencia_idx on public.armados (competencia_id) where competencia_id is not null;

/* ============ 5. FAVORITOS Y PARA DESPUÉS ============ */

create table public.guardados (
  perfil_id   uuid not null references public.perfiles (id) on delete cascade,
  imagen_id   uuid not null references public.imagenes (id) on delete cascade,
  lista       text not null check (lista in ('favorito', 'despues')),
  guardado_en timestamptz not null default now(),
  primary key (perfil_id, imagen_id, lista)
);
create index guardados_imagen_idx on public.guardados (imagen_id);

/* ============ 6. RETO DEL DÍA ============ */

-- La misma lámina para todos. Cuenta un intento por día, con el reloj del servidor.
create table public.retos (
  dia         date not null,
  perfil_id   uuid not null references public.perfiles (id) on delete cascade,
  imagen_id   uuid references public.imagenes (id) on delete set null,
  iniciado_en timestamptz not null default now(),
  duracion_ms integer check (duracion_ms > 0),
  primary key (dia, perfil_id)
);
create index retos_perfil_idx on public.retos (perfil_id, dia desc);
create index retos_imagen_idx on public.retos (imagen_id);

/* ============ PRIVADO ============ */

-- Freno a quien pruebe códigos al azar.
create table privado.intentos (
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  hecho_en  timestamptz not null default now()
);
create index intentos_idx on privado.intentos (perfil_id, hecho_en);
alter table privado.intentos enable row level security;

create function privado.compite(p_competencia bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.competidores c where c.competencia_id = p_competencia and c.perfil_id = (select auth.uid()));
$$;

create function privado.es_rival(p_perfil uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.competidores yo join public.competidores el using (competencia_id)
                 where yo.perfil_id = (select auth.uid()) and el.perfil_id = p_perfil);
$$;

-- Catálogo, propia, o de una competencia en la que participo.
create function privado.ve_imagen(p_imagen uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.imagenes i where i.id = p_imagen and (
    i.clave is not null or i.perfil_id = (select auth.uid()) or exists (
      select 1 from public.competencias k join public.competidores c on c.competencia_id = k.id
      where k.imagen_id = i.id and c.perfil_id = (select auth.uid()))));
$$;

-- Abre una sala con un código libre. Solo la usan las dos funciones de abajo.
create function privado.abrir_sala(yo uuid, p_imagen uuid, p_cols integer, p_filas integer, p_giro boolean, p_revancha bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.competencias; letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ'; c text;
begin
  perform pg_advisory_xact_lock(hashtextextended(yo::text, 1));
  if (select count(*) from public.competencias a join public.competidores j on j.competencia_id = a.id and j.asiento = 1
      where j.perfil_id = yo and a.vence_en > now() and a.terminada_en is null) >= 5
    then return jsonb_build_object('ok', false, 'motivo', 'demasiadas_abiertas'); end if;
  for n in 1..30 loop
    c := substr(letras, random(1, 24), 1) || substr(letras, random(1, 24), 1) || lpad(random(0, 999)::text, 3, '0');
    begin
      insert into public.competencias (codigo, imagen_id, cols, filas, giro, semilla, revancha_de)
      values (c, p_imagen, p_cols, p_filas, p_giro, random(1, 2000000000), p_revancha) returning * into k;
      insert into public.competidores (competencia_id, asiento, perfil_id) values (k.id, 1, yo);
      return jsonb_build_object('ok', true, 'id', k.id, 'codigo', k.codigo);
    exception when exclusion_violation then null; -- código en uso: probamos otro
    end;
  end loop;
  return jsonb_build_object('ok', false, 'motivo', 'sin_codigos');
end $$;

create function privado.crear_competencia(p_imagen uuid, p_cols integer, p_filas integer, p_giro boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid();
begin
  if not exists (select 1 from public.perfiles where id = yo) then return jsonb_build_object('ok', false, 'motivo', 'sin_perfil'); end if;
  if not exists (select 1 from public.imagenes i where i.id = p_imagen and i.retirada_en is null and (i.clave is not null or i.perfil_id = yo))
    then return jsonb_build_object('ok', false, 'motivo', 'imagen_no_disponible'); end if;
  return privado.abrir_sala(yo, p_imagen, p_cols, p_filas, p_giro, null);
end $$;

-- Los errores se devuelven, no se lanzan: lanzar una excepción borraría el intento recién anotado.
create function privado.unirse(p_codigo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); k public.competencias;
begin
  if not exists (select 1 from public.perfiles where id = yo) then return jsonb_build_object('ok', false, 'motivo', 'sin_perfil'); end if;
  delete from privado.intentos where perfil_id = yo and hecho_en < now() - interval '10 minutes';
  if (select count(*) from privado.intentos where perfil_id = yo) >= 10 then return jsonb_build_object('ok', false, 'motivo', 'espera_un_poco'); end if;
  select * into k from public.competencias
   where codigo = upper(regexp_replace(p_codigo, '[^A-Za-z0-9]', '', 'g')) and creada_en <= now() and vence_en > now() for update;
  if not found then
    insert into privado.intentos (perfil_id) values (yo);
    return jsonb_build_object('ok', false, 'motivo', 'codigo_no_vigente');
  end if;
  if exists (select 1 from public.competidores where competencia_id = k.id and perfil_id = yo)
    then return jsonb_build_object('ok', true, 'id', k.id, 'inicia_en', k.inicia_en); end if; -- reconexión
  if k.terminada_en is not null or exists (select 1 from public.competidores where competencia_id = k.id and asiento = 2) then
    insert into privado.intentos (perfil_id) values (yo);
    return jsonb_build_object('ok', false, 'motivo', 'ya_esta_completa');
  end if;
  insert into public.competidores (competencia_id, asiento, perfil_id) values (k.id, 2, yo);
  update public.competencias set inicia_en = now() + interval '5 seconds' where id = k.id returning * into k;
  return jsonb_build_object('ok', true, 'id', k.id, 'inicia_en', k.inicia_en);
end $$;

-- El tiempo lo mide el servidor. Gana el primero; el otro puede terminar y guardar su marca.
create function privado.terminar(p_competencia bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); k public.competencias; j public.competidores; ms integer; ahora timestamptz;
begin
  select * into k from public.competencias where id = p_competencia for update;
  select * into j from public.competidores where competencia_id = p_competencia and perfil_id = yo;
  ahora := clock_timestamp(); -- después de esperar el turno
  if j.asiento is null then return jsonb_build_object('ok', false, 'motivo', 'no_participas'); end if;
  if j.terminado_en is not null then return jsonb_build_object('ok', true, 'gano', k.ganador = j.asiento, 'duracion_ms', j.duracion_ms); end if;
  if k.inicia_en is null or ahora < k.inicia_en then return jsonb_build_object('ok', false, 'motivo', 'no_ha_empezado'); end if;
  if ahora > k.vence_en then return jsonb_build_object('ok', false, 'motivo', 'vencida'); end if;
  if j.rendido_en is not null then return jsonb_build_object('ok', false, 'motivo', 'te_rendiste'); end if;
  ms := greatest(1, extract(epoch from ahora - k.inicia_en) * 1000)::integer;
  if ms < k.cols::integer * k.filas * 250 then return jsonb_build_object('ok', false, 'motivo', 'tiempo_imposible'); end if;
  update public.competidores set terminado_en = ahora, duracion_ms = ms where competencia_id = k.id and asiento = j.asiento;
  update public.competencias set ganador = coalesce(ganador, j.asiento), terminada_en = coalesce(terminada_en, ahora) where id = k.id returning * into k;
  insert into public.armados (perfil_id, imagen_id, competencia_id, titulo, cols, filas, giro, duracion_ms)
  select yo, k.imagen_id, k.id, coalesce((select titulo from public.imagenes where id = k.imagen_id), 'Competencia'), k.cols, k.filas, k.giro, ms;
  return jsonb_build_object('ok', true, 'gano', k.ganador = j.asiento, 'duracion_ms', ms);
end $$;

-- Antes de empezar cancela la sala; ya empezada, gana el rival.
create function privado.rendirse(p_competencia bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.competencias; j public.competidores;
begin
  select * into k from public.competencias where id = p_competencia for update;
  select * into j from public.competidores where competencia_id = p_competencia and perfil_id = auth.uid();
  if j.asiento is null then return jsonb_build_object('ok', false, 'motivo', 'no_participas'); end if;
  if k.terminada_en is not null or k.vence_en <= now() then return jsonb_build_object('ok', false, 'motivo', 'ya_termino'); end if;
  update public.competidores set rendido_en = now() where competencia_id = k.id and asiento = j.asiento;
  update public.competencias set terminada_en = now(), ganador = case when inicia_en is null then null else 3 - j.asiento end where id = k.id;
  return jsonb_build_object('ok', true);
end $$;

-- El primero que la pide abre la sala; el otro, al pedirla, entra en ella.
create function privado.revancha(p_competencia bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); k public.competencias; n public.competencias;
begin
  if not privado.compite(p_competencia) then return jsonb_build_object('ok', false, 'motivo', 'no_participas'); end if;
  select * into k from public.competencias where id = p_competencia for update;
  if k.ganador is null or k.imagen_id is null then return jsonb_build_object('ok', false, 'motivo', 'imagen_no_disponible'); end if;
  select * into n from public.competencias where revancha_de = k.id;
  if found then
    if n.vence_en > now() and n.terminada_en is null then return privado.unirse(n.codigo) || jsonb_build_object('codigo', n.codigo); end if;
    update public.competencias set revancha_de = null where id = n.id;
  end if;
  return privado.abrir_sala(yo, k.imagen_id, k.cols, k.filas, k.giro, k.id);
end $$;

-- Todo lo que necesita la pantalla de una competencia, con la hora del servidor para ajustar el reloj.
-- De paso anota cuántas piezas llevo: la app la consulta cada par de segundos.
create function privado.ver_competencia(p_competencia bigint, p_colocadas integer) returns jsonb
language sql volatile security definer set search_path = '' as $$
  update public.competidores c set colocadas = p_colocadas from public.competencias k
   where c.competencia_id = p_competencia and k.id = c.competencia_id and c.perfil_id = (select auth.uid()) and c.terminado_en is null
     and p_colocadas between 0 and k.cols::integer * k.filas and c.colocadas <> p_colocadas;
  select jsonb_build_object('id', k.id, 'codigo', k.codigo, 'cols', k.cols, 'filas', k.filas, 'giro', k.giro, 'semilla', k.semilla,
    'vence_en', k.vence_en, 'inicia_en', k.inicia_en, 'terminada_en', k.terminada_en, 'ganador', k.ganador, 'ahora', clock_timestamp(),
    'asiento', (select c.asiento from public.competidores c where c.competencia_id = k.id and c.perfil_id = (select auth.uid())),
    'revancha', (select r.codigo from public.competencias r where r.revancha_de = k.id and r.vence_en > now() and r.terminada_en is null),
    'imagen', (select jsonb_build_object('id', i.id, 'clave', i.clave, 'titulo', i.titulo, 'ruta', i.ruta, 'ancho', i.ancho, 'alto', i.alto) from public.imagenes i where i.id = k.imagen_id),
    'jugadores', (select jsonb_agg(jsonb_build_object('asiento', c.asiento, 'nombre', coalesce(p.nombre, 'Cuenta eliminada'), 'pais', p.pais, 'colocadas', c.colocadas, 'duracion_ms', c.duracion_ms, 'rendido', c.rendido_en is not null) order by c.asiento)
                  from public.competidores c left join public.perfiles p on p.id = c.perfil_id where c.competencia_id = k.id))
  from public.competencias k where k.id = p_competencia and privado.compite(k.id);
$$;

/* Reto del día: recorre el catálogo, sin tareas programadas. */
create function privado.lamina_del(p_dia date) returns public.imagenes
language sql stable security definer set search_path = '' as $$
  select i.* from public.imagenes i where i.clave is not null and i.retirada_en is null
  order by md5(i.clave) offset (p_dia - date '2026-01-01') % (select greatest(count(*), 1)::integer from public.imagenes where clave is not null and retirada_en is null) limit 1;
$$;

create function privado.hoy() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'utc')::date $$;

create function privado.ver_reto() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('dia', privado.hoy(), 'clave', i.clave, 'ahora', now(), 'cambia_en', (privado.hoy() + 1)::timestamp at time zone 'utc',
    'mio', (select jsonb_build_object('iniciado_en', r.iniciado_en, 'duracion_ms', r.duracion_ms) from public.retos r where r.dia = privado.hoy() and r.perfil_id = (select auth.uid())),
    'tabla', case when (select auth.uid()) is null then '[]'::jsonb else (select coalesce(jsonb_agg(t order by t.lugar, t.nombre), '[]'::jsonb) from (
      select rank() over (order by r.duracion_ms) as lugar, p.nombre, p.pais, r.duracion_ms, p.id = (select auth.uid()) as soy_yo
      from public.retos r join public.perfiles p on p.id = r.perfil_id where r.dia = privado.hoy() and r.duracion_ms is not null order by r.duracion_ms limit 50) t) end)
  from privado.lamina_del(privado.hoy()) i;
$$;

create function privado.empezar_reto() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); r public.retos;
begin
  if not exists (select 1 from public.perfiles where id = yo) then return jsonb_build_object('ok', false, 'motivo', 'sin_perfil'); end if;
  insert into public.retos (dia, perfil_id, imagen_id) select privado.hoy(), yo, i.id from privado.lamina_del(privado.hoy()) i on conflict do nothing;
  select * into r from public.retos where dia = privado.hoy() and perfil_id = yo;
  return jsonb_build_object('ok', true, 'dia', r.dia, 'iniciado_en', r.iniciado_en, 'duracion_ms', r.duracion_ms, 'ahora', clock_timestamp());
end $$;

create function privado.terminar_reto(p_dia date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); r public.retos; i public.imagenes; ms integer; c integer; f integer;
begin
  select * into r from public.retos where dia = p_dia and perfil_id = yo for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'no_ha_empezado'); end if;
  if r.duracion_ms is not null then return jsonb_build_object('ok', true, 'duracion_ms', r.duracion_ms); end if;
  if r.iniciado_en < now() - interval '1 day' then return jsonb_build_object('ok', false, 'motivo', 'vencida'); end if;
  ms := greatest(1, extract(epoch from clock_timestamp() - r.iniciado_en) * 1000)::integer;
  if ms < 48 * 250 then return jsonb_build_object('ok', false, 'motivo', 'tiempo_imposible'); end if;
  select * into i from public.imagenes where id = r.imagen_id;
  c := case when i.ancho > i.alto then 8 when i.ancho < i.alto then 6 else 7 end;
  f := case when i.ancho > i.alto then 6 when i.ancho < i.alto then 8 else 7 end;
  update public.retos set duracion_ms = ms where dia = p_dia and perfil_id = yo;
  insert into public.armados (perfil_id, imagen_id, titulo, cols, filas, duracion_ms) values (yo, i.id, coalesce(i.titulo, 'Reto del día'), c, f, ms);
  return jsonb_build_object('ok', true, 'duracion_ms', ms);
end $$;

-- Las fotos en Storage las borra antes la app; aquí cae todo lo demás en cascada.
create function privado.borrar_cuenta() returns void
language sql security definer set search_path = '' as $$ delete from auth.users where id = (select auth.uid()); $$;

create function privado.ranking(p_limite integer) returns table (lugar bigint, nombre text, pais text, ganadas bigint, jugadas bigint, soy_yo boolean)
language sql stable security definer set search_path = '' as $$
  select rank() over (order by count(*) filter (where k.ganador = c.asiento) desc, count(*)), p.nombre, p.pais,
         count(*) filter (where k.ganador = c.asiento), count(*), p.id = (select auth.uid())
  from public.competencias k join public.competidores c on c.competencia_id = k.id join public.perfiles p on p.id = c.perfil_id
  where k.ganador is not null and (select auth.uid()) is not null
  group by p.id order by 1, p.nombre limit least(greatest(p_limite, 1), 100);
$$;

/* ============ FUNCIONES QUE LLAMA LA APP ============ */

-- Crea perfil y contacto juntos, o ninguno.
create function public.registrar_perfil(nombre text, pais text, telefono text default null) returns void
language sql security invoker set search_path = '' as $$
  insert into public.perfiles (id, nombre, pais) values ((select auth.uid()), btrim($1), $2);
  insert into public.contactos (perfil_id, telefono) select (select auth.uid()), $3 where $3 is not null;
$$;
create function public.crear_competencia(imagen uuid, cols integer, filas integer, giro boolean default false) returns jsonb language sql security invoker set search_path = '' as $$ select privado.crear_competencia($1, $2, $3, $4) $$;
create function public.unirse_competencia(codigo text) returns jsonb language sql security invoker set search_path = '' as $$ select privado.unirse($1) $$;
create function public.terminar_competencia(competencia bigint) returns jsonb language sql security invoker set search_path = '' as $$ select privado.terminar($1) $$;
create function public.rendirse_competencia(competencia bigint) returns jsonb language sql security invoker set search_path = '' as $$ select privado.rendirse($1) $$;
create function public.revancha_competencia(competencia bigint) returns jsonb language sql security invoker set search_path = '' as $$ select privado.revancha($1) $$;
create function public.ver_competencia(competencia bigint, colocadas integer default null) returns jsonb language sql volatile security invoker set search_path = '' as $$ select privado.ver_competencia($1, $2) $$;
create function public.borrar_mi_cuenta() returns void language sql security invoker set search_path = '' as $$ select privado.borrar_cuenta() $$;
create function public.ver_reto() returns jsonb language sql stable security invoker set search_path = '' as $$ select privado.ver_reto() $$;
create function public.empezar_reto() returns jsonb language sql security invoker set search_path = '' as $$ select privado.empezar_reto() $$;
create function public.terminar_reto(dia date) returns jsonb language sql security invoker set search_path = '' as $$ select privado.terminar_reto($1) $$;
create function public.ranking_general(limite integer default 50) returns table (lugar bigint, nombre text, pais text, ganadas bigint, jugadas bigint, soy_yo boolean) language sql stable security invoker set search_path = '' as $$ select * from privado.ranking($1) $$;

-- Con quién jugué y cómo vamos.
create view public.mis_rivales with (security_invoker = true) as
  select el.perfil_id as rival_id, coalesce(p.nombre, 'Cuenta eliminada') as nombre, p.pais, count(*) as jugadas,
         count(*) filter (where k.ganador = yo.asiento) as ganadas, count(*) filter (where k.ganador = el.asiento) as perdidas,
         max(k.terminada_en) as ultima_en
  from public.competidores yo
  join public.competidores el on el.competencia_id = yo.competencia_id and el.asiento <> yo.asiento
  join public.competencias k on k.id = yo.competencia_id
  left join public.perfiles p on p.id = el.perfil_id
  where yo.perfil_id = (select auth.uid()) and k.ganador is not null
  group by el.perfil_id, p.nombre, p.pais;

/* ============ PERMISOS ============ */

alter table public.paises enable row level security;
alter table public.perfiles enable row level security;
alter table public.contactos enable row level security;
alter table public.imagenes enable row level security;
alter table public.partidas enable row level security;
alter table public.competencias enable row level security;
alter table public.competidores enable row level security;
alter table public.armados enable row level security;
alter table public.guardados enable row level security;
alter table public.retos enable row level security;

create policy "todos ven los países" on public.paises for select to anon, authenticated using (true);
create policy "veo mi perfil y el de mis rivales" on public.perfiles for select to authenticated using (id = (select auth.uid()) or privado.es_rival(id));
create policy "creo mi perfil" on public.perfiles for insert to authenticated with check (id = (select auth.uid()));
create policy "edito mi perfil" on public.perfiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "mi contacto" on public.contactos for all to authenticated using (perfil_id = (select auth.uid())) with check (perfil_id = (select auth.uid()));
create policy "el catálogo es público" on public.imagenes for select to anon using (clave is not null);
create policy "veo catálogo, mis fotos y las de mis competencias" on public.imagenes for select to authenticated
  using (clave is not null or perfil_id = (select auth.uid()) or privado.ve_imagen(id));
create policy "subo mis fotos" on public.imagenes for insert to authenticated
  with check (perfil_id = (select auth.uid()) and clave is null and ruta like (select auth.uid())::text || '/%');
create policy "edito mis fotos" on public.imagenes for update to authenticated using (perfil_id = (select auth.uid())) with check (perfil_id = (select auth.uid()));
create policy "borro mis fotos" on public.imagenes for delete to authenticated using (perfil_id = (select auth.uid()));
create policy "mis partidas" on public.partidas for all to authenticated using (perfil_id = (select auth.uid()))
  with check (perfil_id = (select auth.uid()) and privado.ve_imagen(imagen_id));
create policy "mis competencias" on public.competencias for select to authenticated using (privado.compite(id));
create policy "jugadores de mis competencias" on public.competidores for select to authenticated using (privado.compite(competencia_id));
create policy "veo mis armados" on public.armados for select to authenticated using (perfil_id = (select auth.uid()));
create policy "registro lo que armo a solas" on public.armados for insert to authenticated
  with check (perfil_id = (select auth.uid()) and competencia_id is null and privado.ve_imagen(imagen_id));
create policy "califico lo mío" on public.armados for update to authenticated using (perfil_id = (select auth.uid())) with check (perfil_id = (select auth.uid()));
create policy "borro de mi historial" on public.armados for delete to authenticated using (perfil_id = (select auth.uid()));
create policy "mis retos" on public.retos for select to authenticated using (perfil_id = (select auth.uid()));
create policy "mis guardados" on public.guardados for all to authenticated using (perfil_id = (select auth.uid()))
  with check (perfil_id = (select auth.uid()) and privado.ve_imagen(imagen_id));

revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.paises to anon, authenticated;
grant select on public.imagenes to anon, authenticated;
grant select, insert (id, nombre, pais), update (nombre, pais) on public.perfiles to authenticated;
grant select, insert, update, delete on public.contactos, public.partidas to authenticated;
grant insert (id, perfil_id, titulo, tema, ruta, ancho, alto), update (titulo, retirada_en), delete on public.imagenes to authenticated;
grant select on public.competencias, public.competidores, public.mis_rivales to authenticated;
grant select, insert (perfil_id, imagen_id, titulo, cols, filas, giro, duracion_ms, calificacion, terminado_en), update (calificacion), delete on public.armados to authenticated;
grant select, insert, delete on public.guardados to authenticated;
grant select on public.retos to authenticated;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema privado from public, anon, authenticated;
grant usage on schema privado to authenticated, anon;
grant execute on function privado.compite, privado.es_rival, privado.ve_imagen, privado.crear_competencia, privado.unirse, privado.terminar, privado.rendirse,
  privado.revancha, privado.ver_competencia, privado.ver_reto, privado.empezar_reto, privado.terminar_reto, privado.ranking, privado.borrar_cuenta to authenticated;
grant execute on function privado.ver_reto to anon;
grant execute on function public.registrar_perfil, public.crear_competencia, public.unirse_competencia, public.terminar_competencia, public.rendirse_competencia, public.revancha_competencia,
  public.ver_competencia, public.ver_reto, public.empezar_reto, public.terminar_reto, public.ranking_general, public.borrar_mi_cuenta to authenticated;
grant execute on function public.ver_reto to anon;

/* ============ ARCHIVOS ============ */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('fotos', 'fotos', false, 4194304, array['image/jpeg']);
create policy "veo mis fotos y las de mis competencias" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and ((storage.foldername(name))[1] = (select auth.uid())::text or exists (select 1 from public.imagenes i where i.ruta = name)));
create policy "subo a mi carpeta" on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "borro de mi carpeta" on storage.objects for delete to authenticated using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

/* ============ DATOS INICIALES ============ */


insert into public.paises (codigo, nombre, prefijo) values
('AF','Afganistán','+93'),
('AL','Albania','+355'),
('DE','Alemania','+49'),
('AD','Andorra','+376'),
('AO','Angola','+244'),
('AI','Anguila','+1'),
('AG','Antigua y Barbuda','+1'),
('SA','Arabia Saudita','+966'),
('DZ','Argelia','+213'),
('AR','Argentina','+54'),
('AM','Armenia','+374'),
('AW','Aruba','+297'),
('AU','Australia','+61'),
('AT','Austria','+43'),
('AZ','Azerbaiyán','+994'),
('BS','Bahamas','+1'),
('BD','Bangladés','+880'),
('BB','Barbados','+1'),
('BH','Baréin','+973'),
('BE','Bélgica','+32'),
('BZ','Belice','+501'),
('BJ','Benín','+229'),
('BM','Bermudas','+1'),
('BY','Bielorrusia','+375'),
('BO','Bolivia','+591'),
('BA','Bosnia y Herzegovina','+387'),
('BW','Botsuana','+267'),
('BR','Brasil','+55'),
('BN','Brunéi','+673'),
('BG','Bulgaria','+359'),
('BF','Burkina Faso','+226'),
('BI','Burundi','+257'),
('BT','Bután','+975'),
('CV','Cabo Verde','+238'),
('KH','Camboya','+855'),
('CM','Camerún','+237'),
('CA','Canadá','+1'),
('BQ','Caribe neerlandés','+599'),
('QA','Catar','+974'),
('TD','Chad','+235'),
('CZ','Chequia','+420'),
('CL','Chile','+56'),
('CN','China','+86'),
('CY','Chipre','+357'),
('VA','Ciudad del Vaticano','+39'),
('CO','Colombia','+57'),
('KM','Comoras','+269'),
('KP','Corea del Norte','+850'),
('KR','Corea del Sur','+82'),
('CR','Costa Rica','+506'),
('CI','Côte d’Ivoire','+225'),
('HR','Croacia','+385'),
('CU','Cuba','+53'),
('CW','Curazao','+599'),
('DK','Dinamarca','+45'),
('DM','Dominica','+1'),
('EC','Ecuador','+593'),
('EG','Egipto','+20'),
('SV','El Salvador','+503'),
('AE','Emiratos Árabes Unidos','+971'),
('ER','Eritrea','+291'),
('SK','Eslovaquia','+421'),
('SI','Eslovenia','+386'),
('ES','España','+34'),
('US','Estados Unidos','+1'),
('EE','Estonia','+372'),
('SZ','Eswatini','+268'),
('ET','Etiopía','+251'),
('PH','Filipinas','+63'),
('FI','Finlandia','+358'),
('FJ','Fiyi','+679'),
('FR','Francia','+33'),
('GA','Gabón','+241'),
('GM','Gambia','+220'),
('GE','Georgia','+995'),
('GH','Ghana','+233'),
('GI','Gibraltar','+350'),
('GD','Granada','+1'),
('GR','Grecia','+30'),
('GL','Groenlandia','+299'),
('GP','Guadalupe','+590'),
('GU','Guam','+1'),
('GT','Guatemala','+502'),
('GF','Guayana Francesa','+594'),
('GG','Guernsey','+44'),
('GN','Guinea','+224'),
('GQ','Guinea Ecuatorial','+240'),
('GW','Guinea-Bisáu','+245'),
('GY','Guyana','+592'),
('HT','Haití','+509'),
('HN','Honduras','+504'),
('HU','Hungría','+36'),
('IN','India','+91'),
('ID','Indonesia','+62'),
('IQ','Irak','+964'),
('IR','Irán','+98'),
('IE','Irlanda','+353'),
('AC','Isla Ascensión','+247'),
('IM','Isla de Man','+44'),
('CX','Isla de Navidad','+61'),
('NF','Isla Norfolk','+672'),
('IS','Islandia','+354'),
('AX','Islas Åland','+358'),
('KY','Islas Caimán','+1'),
('CC','Islas Cocos','+61'),
('CK','Islas Cook','+682'),
('FO','Islas Feroe','+298'),
('FK','Islas Malvinas','+500'),
('MP','Islas Marianas del Norte','+1'),
('MH','Islas Marshall','+692'),
('SB','Islas Salomón','+677'),
('TC','Islas Turcas y Caicos','+1'),
('VG','Islas Vírgenes Británicas','+1'),
('VI','Islas Vírgenes de EE. UU.','+1'),
('IL','Israel','+972'),
('IT','Italia','+39'),
('JM','Jamaica','+1'),
('JP','Japón','+81'),
('JE','Jersey','+44'),
('JO','Jordania','+962'),
('KZ','Kazajistán','+7'),
('KE','Kenia','+254'),
('KG','Kirguistán','+996'),
('KI','Kiribati','+686'),
('XK','Kosovo','+383'),
('KW','Kuwait','+965'),
('LA','Laos','+856'),
('LS','Lesoto','+266'),
('LV','Letonia','+371'),
('LB','Líbano','+961'),
('LR','Liberia','+231'),
('LY','Libia','+218'),
('LI','Liechtenstein','+423'),
('LT','Lituania','+370'),
('LU','Luxemburgo','+352'),
('MK','Macedonia del Norte','+389'),
('MG','Madagascar','+261'),
('MY','Malasia','+60'),
('MW','Malaui','+265'),
('MV','Maldivas','+960'),
('ML','Mali','+223'),
('MT','Malta','+356'),
('MA','Marruecos','+212'),
('MQ','Martinica','+596'),
('MU','Mauricio','+230'),
('MR','Mauritania','+222'),
('YT','Mayotte','+262'),
('MX','México','+52'),
('FM','Micronesia','+691'),
('MD','Moldavia','+373'),
('MC','Mónaco','+377'),
('MN','Mongolia','+976'),
('ME','Montenegro','+382'),
('MS','Montserrat','+1'),
('MZ','Mozambique','+258'),
('MM','Myanmar (Birmania)','+95'),
('NA','Namibia','+264'),
('NR','Nauru','+674'),
('NP','Nepal','+977'),
('NI','Nicaragua','+505'),
('NE','Níger','+227'),
('NG','Nigeria','+234'),
('NU','Niue','+683'),
('NO','Noruega','+47'),
('NC','Nueva Caledonia','+687'),
('NZ','Nueva Zelanda','+64'),
('OM','Omán','+968'),
('NL','Países Bajos','+31'),
('PK','Pakistán','+92'),
('PW','Palaos','+680'),
('PA','Panamá','+507'),
('PG','Papúa Nueva Guinea','+675'),
('PY','Paraguay','+595'),
('PE','Perú','+51'),
('PF','Polinesia Francesa','+689'),
('PL','Polonia','+48'),
('PT','Portugal','+351'),
('PR','Puerto Rico','+1'),
('HK','RAE de Hong Kong (China)','+852'),
('MO','RAE de Macao (China)','+853'),
('GB','Reino Unido','+44'),
('CF','República Centroafricana','+236'),
('CG','República del Congo','+242'),
('CD','República Democrática del Congo','+243'),
('DO','República Dominicana','+1'),
('RE','Reunión','+262'),
('RW','Ruanda','+250'),
('RO','Rumania','+40'),
('RU','Rusia','+7'),
('EH','Sáhara Occidental','+212'),
('WS','Samoa','+685'),
('AS','Samoa Americana','+1'),
('BL','San Bartolomé','+590'),
('KN','San Cristóbal y Nieves','+1'),
('SM','San Marino','+378'),
('MF','San Martín','+590'),
('PM','San Pedro y Miquelón','+508'),
('VC','San Vicente y las Granadinas','+1'),
('SH','Santa Elena','+290'),
('LC','Santa Lucía','+1'),
('ST','Santo Tomé y Príncipe','+239'),
('SN','Senegal','+221'),
('RS','Serbia','+381'),
('SC','Seychelles','+248'),
('SL','Sierra Leona','+232'),
('SG','Singapur','+65'),
('SX','Sint Maarten','+1'),
('SY','Siria','+963'),
('SO','Somalia','+252'),
('LK','Sri Lanka','+94'),
('ZA','Sudáfrica','+27'),
('SD','Sudán','+249'),
('SS','Sudán del Sur','+211'),
('SE','Suecia','+46'),
('CH','Suiza','+41'),
('SR','Surinam','+597'),
('SJ','Svalbard y Jan Mayen','+47'),
('TH','Tailandia','+66'),
('TW','Taiwán','+886'),
('TZ','Tanzania','+255'),
('TJ','Tayikistán','+992'),
('IO','Territorio Británico del Océano Índico','+246'),
('PS','Territorios Palestinos','+970'),
('TL','Timor Oriental','+670'),
('TG','Togo','+228'),
('TK','Tokelau','+690'),
('TO','Tonga','+676'),
('TT','Trinidad y Tobago','+1'),
('TA','Tristán de Acuña','+290'),
('TN','Túnez','+216'),
('TM','Turkmenistán','+993'),
('TR','Turquía','+90'),
('TV','Tuvalu','+688'),
('UA','Ucrania','+380'),
('UG','Uganda','+256'),
('UY','Uruguay','+598'),
('UZ','Uzbekistán','+998'),
('VU','Vanuatu','+678'),
('VE','Venezuela','+58'),
('VN','Vietnam','+84'),
('WF','Wallis y Futuna','+681'),
('YE','Yemen','+967'),
('DJ','Yibuti','+253'),
('ZM','Zambia','+260'),
('ZW','Zimbabue','+263');

insert into public.imagenes (clave, titulo, tema, ruta, ancho, alto) values
('fiordo','Fiordo al atardecer','Paisajes','catalogo/fiordo.jpg',1600,1200),
('ladera','Casas de la ladera','Ciudades','catalogo/ladera.jpg',1200,1600),
('arrecife','Vuelta por el arrecife','Naturaleza','catalogo/arrecife.jpg',1600,1200),
('librero','El librero de los gatos','Patrones','catalogo/librero.jpg',1600,1200),
('tucan','Tucán en la selva','Naturaleza','catalogo/tucan.jpg',1200,1600),
('globos','Globos sobre el valle','Paisajes','catalogo/globos.jpg',1600,1200),
('frutas','Fruta partida','Patrones','catalogo/frutas.jpg',1400,1400),
('ciudad','Bahía de noche','Ciudades','catalogo/ciudad.jpg',1600,1200),
('medianoche','Jardín de medianoche','Naturaleza','catalogo/medianoche.jpg',1200,1600),
('azulejos','Muro de azulejos','Patrones','catalogo/azulejos.jpg',1500,1200),
('tulipanes','Campo de tulipanes','Paisajes','catalogo/tulipanes.jpg',1600,1200),
('cosmos','Ruta a Saturno','Naturaleza','catalogo/cosmos.jpg',1600,1200);
