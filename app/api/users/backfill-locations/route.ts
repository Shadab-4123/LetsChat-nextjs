import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Hardcoded Indian city coordinates for backfilling existing users
const INDIAN_CITIES = [
  { name: "Delhi", latitude: 28.6139, longitude: 77.209 },
  { name: "Mumbai", latitude: 19.076, longitude: 72.8777 },
  { name: "Bangalore", latitude: 12.9716, longitude: 77.5946 },
  { name: "Chennai", latitude: 13.0827, longitude: 80.2707 },
  { name: "Kolkata", latitude: 22.5726, longitude: 88.3639 },
  { name: "Hyderabad", latitude: 17.385, longitude: 78.4867 },
  { name: "Pune", latitude: 18.5204, longitude: 73.8567 },
  { name: "Jaipur", latitude: 26.9124, longitude: 75.7873 },
  { name: "Ahmedabad", latitude: 23.0225, longitude: 72.5714 },
  { name: "Lucknow", latitude: 26.8467, longitude: 80.9462 },
  { name: "Chandigarh", latitude: 30.7333, longitude: 76.7794 },
  { name: "Bhopal", latitude: 23.2599, longitude: 77.4126 },
  { name: "Kochi", latitude: 9.9312, longitude: 76.2673 },
  { name: "Guwahati", latitude: 26.1445, longitude: 91.7362 },
  { name: "Patna", latitude: 25.6093, longitude: 85.1376 },
  { name: "Indore", latitude: 22.7196, longitude: 75.8577 },
  { name: "Nagpur", latitude: 21.1458, longitude: 79.0882 },
  { name: "Varanasi", latitude: 25.3176, longitude: 82.9739 },
  { name: "Srinagar", latitude: 34.0837, longitude: 74.7973 },
  { name: "Thiruvananthapuram", latitude: 8.5241, longitude: 76.9366 },
];

// Temporary one-time endpoint to assign random Indian city coords to existing users
export async function POST() {
  try {
    const usersWithoutLocation = await prisma.user.findMany({
      where: {
        OR: [
          { latitude: { isSet: false } },
          { latitude: null },
        ],
      },
      select: { id: true },
    });

    if (usersWithoutLocation.length === 0) {
      return NextResponse.json({ message: "All users already have locations", updated: 0 });
    }

    let updatedCount = 0;

    for (const user of usersWithoutLocation) {
      const city = INDIAN_CITIES[updatedCount % INDIAN_CITIES.length];

      // Add slight randomness (±0.05 degrees ~5km) so markers don't stack exactly
      const jitterLat = (Math.random() - 0.5) * 0.1;
      const jitterLng = (Math.random() - 0.5) * 0.1;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          latitude: city.latitude + jitterLat,
          longitude: city.longitude + jitterLng,
        },
      });

      updatedCount++;
    }

    return NextResponse.json({
      message: `Backfilled ${updatedCount} users with Indian city locations`,
      updated: updatedCount,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 500 }
    );
  }
}
