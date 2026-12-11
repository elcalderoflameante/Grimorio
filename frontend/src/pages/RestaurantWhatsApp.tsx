import { WhatsAppOutlined } from '@ant-design/icons';
import { restaurantContact } from './restaurantContent';

export default function RestaurantWhatsApp() {
  if (!restaurantContact.whatsapp) return null;

  return (
    <a className="caldero-whatsapp-float" href={`https://wa.me/${restaurantContact.whatsapp}`}
      target="_blank" rel="noopener noreferrer" aria-label="Contactar por WhatsApp" title="Contactar por WhatsApp">
      <WhatsAppOutlined aria-hidden="true" />
    </a>
  );
}
