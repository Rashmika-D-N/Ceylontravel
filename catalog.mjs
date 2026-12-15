export const locations = ['Colombo', 'Bandaranaike Airport', 'Negombo', 'Kandy', 'Nuwara Eliya', 'Ella', 'Galle', 'Mirissa', 'Yala', 'Sigiriya', 'Trincomalee', 'Jaffna'];
export const categories = ['Sedan', 'SUV', 'Van', 'Minibus', '4×4'];
export const modes = { self: 'Self-drive', chauffeur: 'With a driver', both: 'Self-drive or with a driver', driver: 'Driver only' };

export const samples = [
  { id: 'swift-hybrid', title: 'City Hybrid', category: 'Sedan', mode: 'both', location: 'Colombo', seats: 4, rate: 9500, transmission: 'Automatic', image: '/assets/sedan.webp', description: 'A comfortable hybrid sedan for airport pickups, city breaks and easy weekends along the coast.' },
  { id: 'highland-4x4', title: 'Highland 4×4', category: '4×4', mode: 'both', location: 'Ella', seats: 5, rate: 18500, transmission: 'Automatic', image: '/assets/4x4.webp', description: 'Extra room and ground clearance for tea-country roads and a scenic drive through the central highlands.' },
  { id: 'touring-van', title: 'Touring Van', category: 'Van', mode: 'chauffeur', location: 'Bandaranaike Airport', seats: 8, rate: 22000, transmission: 'Automatic', image: '/assets/van.webp', description: 'A spacious passenger van with a driver and room for a group, luggage and a longer itinerary.' },
  { id: 'coastal-suv', title: 'Coastal SUV', category: 'SUV', mode: 'self', location: 'Galle', seats: 5, rate: 14500, transmission: 'Automatic', image: '/assets/suv.webp', description: 'An easy-driving crossover for coastal getaways, with space for the bags and beach gear.' },
  { id: 'kandy-sedan', title: 'Hill Country Sedan', category: 'Sedan', mode: 'chauffeur', location: 'Kandy', seats: 4, rate: 12500, transmission: 'Automatic', image: '/assets/sedan.webp', description: 'A private car and driver for a route through Kandy and the surrounding hills.' },
  { id: 'safari-4x4', title: 'Safari 4×4', category: '4×4', mode: 'chauffeur', location: 'Yala', seats: 5, rate: 20000, transmission: 'Manual', image: '/assets/4x4.webp', description: 'A high-clearance vehicle with a driver for rural roads near the national park.' },
  { id: 'airport-suv', title: 'Airport Crossover', category: 'SUV', mode: 'both', location: 'Negombo', seats: 5, rate: 15200, transmission: 'Automatic', image: '/assets/suv.webp', description: 'An automatic crossover for early airport pickups and longer drives around the island.' },
  { id: 'south-van', title: 'South Coast Minibus', category: 'Minibus', mode: 'both', location: 'Mirissa', seats: 10, rate: 24000, transmission: 'Manual', image: '/assets/van.webp', description: 'A minibus with room for a group and luggage along Sri Lanka’s south coast.' },
  { id: 'private-driver', title: 'Private Tour Driver', category: 'Driver', mode: 'driver', location: 'Colombo', seats: 0, rate: 8500, transmission: '', image: '/assets/driver.webp', description: 'Sample English and Sinhala-speaking driver profile for travelers who already have a vehicle.' }
];
