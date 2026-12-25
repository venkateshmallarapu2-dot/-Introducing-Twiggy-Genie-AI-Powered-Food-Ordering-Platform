import { redirect } from 'next/navigation';

/** /restaurants (no id) → the restaurant listing page at /restaurant */
export default function RestaurantsIndexPage() {
  redirect('/restaurant');
}
