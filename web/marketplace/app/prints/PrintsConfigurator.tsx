'use client';

import PrintConfigurator from '../../components/print/PrintConfigurator';

export default function PrintsConfigurator() {
  return (
    <PrintConfigurator
      artistTier="established"
      timeState="T1"
      demandIndex={50}
      onAddToCart={(config, pricing) => {
        console.log('Add to cart:', config, pricing);
        // TODO: Wire up cart integration
        alert('Print configuration added to cart!');
      }}
    />
  );
}
