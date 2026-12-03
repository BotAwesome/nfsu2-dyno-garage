// Own renders of the cars (npm run game:render).
const files = import.meta.glob('../assets/cars/*.webp', { eager: true, query: '?url', import: 'default' });

export const carPicture = (carId) => files[`../assets/cars/${carId}.webp`];
