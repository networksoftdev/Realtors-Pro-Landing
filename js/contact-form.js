const CONTACT_FORM_DEFAULT_INTEREST = 'Solicito asesoría inmobiliaria y me gustaría conocer las opciones disponibles.';

function normalizeContactPropertyName(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-');
}

function createPropertyInterest(propertyName, details) {
  const lines = [
    'Solicito asesoría sobre esta propiedad:',
    `Propiedad: ${propertyName}`,
  ];
  const labels = {
    location: 'Ubicación',
    type: 'Tipo de inmueble',
    price: 'Precio',
    area: 'Superficie',
    built_area: 'Superficie construida',
    bedrooms: 'Recámaras',
    bathrooms: 'Baños',
    parking: 'Estacionamiento',
  };

  Object.entries(labels).forEach(([key, label]) => {
    if (details[key]) {
      lines.push(`${label}: ${details[key]}`);
    }
  });
  return lines.join('\n');
}

async function getContactPropertyInterest(parameters) {
  const propertyName = parameters.get('propiedad') || parameters.get('property');
  if (!propertyName) {
    return CONTACT_FORM_DEFAULT_INTEREST;
  }

  const details = {
    location: parameters.get('ubicacion'),
    type: parameters.get('tipo'),
    price: parameters.get('precio'),
    area: parameters.get('area'),
    built_area: parameters.get('built_area'),
    bedrooms: parameters.get('bedrooms'),
    bathrooms: parameters.get('bathrooms'),
    parking: parameters.get('parking'),
  };

  try {
    const response = await fetch('/data/properties.json');
    if (!response.ok) {
      throw new Error(`El catálogo respondió ${response.status}.`);
    }
    const catalog = await response.json();
    const property = catalog.properties.find((item) =>
      normalizeContactPropertyName(item.name) === normalizeContactPropertyName(propertyName)
    );
    if (property) {
      const specs = property.technical_specs || {};
      details.location = details.location || property.location;
      details.type = details.type || specs.type;
      details.price = details.price || specs.reference_price || specs.starting_price;
      details.area = details.area || specs.area;
      details.built_area = details.built_area || specs.built_area;
      details.bedrooms = details.bedrooms || specs.bedrooms;
      details.bathrooms = details.bathrooms || specs.bathrooms;
      details.parking = details.parking || specs.parking;
    }
  } catch (error) {
    console.warn('No se pudieron cargar detalles adicionales de la propiedad:', error);
  }

  return createPropertyInterest(propertyName, details);
}

function initializeContactForm() {
  const form = document.getElementById('contact-form');
  if (!form) {
    return;
  }

  const interest = document.getElementById('mensaje');
  const submitButton = form.querySelector('button[type="submit"]');
  const updateSubmitButton = () => {
    submitButton.textContent = interest.value.trim()
      ? 'Enviar solicitud'
      : 'Escribe tu solicitud';
  };
  const parameters = new URLSearchParams(window.location.search);
  const propertyName = parameters.get('propiedad') || parameters.get('property');
  const initialInterest = propertyName
    ? createPropertyInterest(propertyName, {
      location: parameters.get('ubicacion'),
      type: parameters.get('tipo'),
      price: parameters.get('precio'),
      area: parameters.get('area'),
      built_area: parameters.get('built_area'),
      bedrooms: parameters.get('bedrooms'),
      bathrooms: parameters.get('bathrooms'),
      parking: parameters.get('parking'),
    })
    : CONTACT_FORM_DEFAULT_INTEREST;
  interest.value = initialInterest;
  updateSubmitButton();
  interest.addEventListener('input', updateSubmitButton);
  const interestReady = getContactPropertyInterest(parameters).then((text) => {
    if (interest.value === initialInterest) {
      interest.value = text;
      updateSubmitButton();
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await interestReady;

    const formData = new FormData(form);
    const name = formData.get('name').trim();
    const phone = formData.get('phone').trim();
    const interestMessage = formData.get('mensaje').trim();
    const message = [
      `Hola, mi nombre es ${name}.`,
      `Mi número de contacto es ${phone}.`,
      '',
      // 'Mi solicitud de asesoría:',
      interestMessage,
    ].join('\n');
    const whatsappNumber = document.querySelector('[data-whatsapp-number]').dataset.whatsappNumber;
    const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;

    if (typeof window.fbq === 'function') {
      window.fbq('track', 'CompleteRegistration');
    }
    window.location.assign(whatsappUrl);
  });
}

initializeContactForm();
