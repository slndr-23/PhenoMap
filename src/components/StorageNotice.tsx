export const STORAGE_WARNING =
  'PhenoMap guarda todo únicamente en este dispositivo y navegador. Para poder recuperar tus datos, crea una copia de seguridad desde Ajustes. Excel y PDF son solo reportes.';

export function StorageNotice({ children }: { children?: React.ReactNode }) {
  return (
    <div className="notice" role="note">
      <strong>Tus datos solo viven en este dispositivo.</strong>
      <p style={{ margin: '.25rem 0 0' }}>{STORAGE_WARNING}</p>
      {children}
    </div>
  );
}
