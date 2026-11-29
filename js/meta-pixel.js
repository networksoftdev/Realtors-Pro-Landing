(function initializeMetaPixel(window, document) {
  const pixelId = '1174392331728091';

  (function (f, b, e, v, n, t, s) {
    if (f.fbq) return;
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!f._fbq) f._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    t = b.createElement(e);
    t.async = true;
    t.src = v;
    s = b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t, s);
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');

  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');

  function getPropertyId(property) {
    const explicitId = property.meta_catalog_id || property.catalog_id || property.retailer_id;
    if (explicitId) return String(explicitId);

    return String(property.name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function getPrice(property) {
    const specs = property.technical_specs || {};
    const price = specs.reference_price || specs.starting_price;
    if (typeof price === 'number' && Number.isFinite(price)) return price;
    if (typeof price !== 'string') return undefined;

    const firstAmount = price.match(/[\d,.]+/);
    if (!firstAmount) return undefined;
    const numericPrice = Number(firstAmount[0].replace(/,/g, ''));
    return Number.isFinite(numericPrice) ? numericPrice : undefined;
  }

  function trackPropertyCatalog(properties, category) {
    const items = properties
      .filter((property) => property && property.name)
      .map((property) => ({ id: getPropertyId(property), quantity: 1 }));

    if (items.length === 0) return;

    window.fbq('track', 'ViewContent', {
      content_ids: items.map((item) => item.id),
      content_type: 'product',
      content_name: category || 'Catálogo de propiedades',
      content_category: 'Real Estate',
      contents: items,
    });
  }

  function trackProperty(property) {
    if (!property || !property.name) return;

    const id = getPropertyId(property);
    const price = getPrice(property);
    const payload = {
      content_ids: [id],
      content_type: 'product',
      content_name: property.name,
      content_category: property.technical_specs?.type || 'Real Estate',
      contents: [{ id, quantity: 1 }],
    };

    if (price !== undefined) {
      payload.value = price;
      payload.currency = 'MXN';
      payload.contents[0].item_price = price;
    }

    window.fbq('track', 'ViewContent', payload);
  }

  window.realtorsMetaPixel = {
    trackProperty,
    trackPropertyCatalog,
  };
})(window, document);
