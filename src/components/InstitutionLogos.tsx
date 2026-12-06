type InstitutionLogosProps = {
  variant: 'compact' | 'large';
  showNames?: boolean;
};

const INSTITUTIONS = [
  { src: '/logos/fisc.png', name: 'FISC', alt: 'Facultad de Ingeniería en Sistemas Computacionales' },
  { src: '/logos/utp.png', name: 'UTP', alt: 'Universidad Tecnológica de Panamá' },
  { src: '/logos/uvg-gold.png', name: 'UVG', alt: 'Universidad del Valle de Guatemala' },
] as const;

export default function InstitutionLogos({ variant, showNames = false }: InstitutionLogosProps) {
  const sizeClass = variant === 'compact' ? 'institution-logos institution-logos--compact' : 'institution-logos institution-logos--large';
  return (
    <div className={sizeClass} role="group" aria-label="Instituciones académicas">
      {INSTITUTIONS.map((institution) => (
        <div className="institution-logo" key={institution.name}>
          <img src={institution.src} alt={institution.alt} />
          {showNames && <span>{institution.name}</span>}
        </div>
      ))}
    </div>
  );
}