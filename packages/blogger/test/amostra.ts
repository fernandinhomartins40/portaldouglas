import resumo from '../../../docs/design/amostra-feed-blogger.json' with { type: 'json' };
import completo from './fixtures/feed-completo-5.json' with { type: 'json' };
import type { EntradaBlogger, RespostaFeed } from '../src/index.js';

/** Feed summary real: 150 posts com marcadores reais. */
export const amostraResumo = (resumo as unknown as RespostaFeed).feed.entry as EntradaBlogger[];
/** Feed completo real: 5 posts com o HTML do corpo. */
export const amostraCompleta = (completo as unknown as RespostaFeed).feed.entry as EntradaBlogger[];
