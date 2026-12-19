/**
 * O FertiLog roda dentro do portal fertiflora.vercel.app, debaixo de /logistica (basePath no
 * next.config). Link do Next, router e redirect() já levam o prefixo sozinhos; fetch, <a href>,
 * <img>/<Image> com caminho em texto, window.location e Location manual precisam de comBase().
 */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? ''
export const comBase = (caminho: string) => `${BASE}${caminho}`
