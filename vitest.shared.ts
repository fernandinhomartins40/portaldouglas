// Condições de resolução para o Vitest importar o código-fonte TypeScript de @pd/* (condição
// "@pd/source") sem build. Repetimos os padrões do Vite, porque `conditions` substitui os padrões.
export const condicoesServidor = ['@pd/source', 'module', 'node', 'development|production'];
export const condicoesCliente = ['@pd/source', 'module', 'browser', 'development|production'];

export const resolvePdNode = {
  resolve: { conditions: condicoesServidor },
  ssr: { resolve: { conditions: condicoesServidor, externalConditions: ['@pd/source'] } },
};
