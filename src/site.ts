/** The language this page was written in: English at the root of the site, French one folder down, in fr/. */
export const PAGE_LANGUAGE = document.documentElement.lang

/** The root of the site, whichever page is open. */
export const SITE = new URL(PAGE_LANGUAGE === 'en' ? '.' : '..', location.href)
