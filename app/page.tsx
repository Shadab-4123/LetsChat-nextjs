import Link from "next/link";
import { MessageCircle, ArrowRight, Zap, Shield, Users, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import UserLocationMap from "@/components/user-location-map";

// TODO: If user is already logged in, redirect to /chat
// Use getServerSession() from next-auth to check on the server side
// import { getServerSession } from "next-auth";
// import { authOptions } from "@/lib/auth";
// import { redirect } from "next/navigation";
// const session = await getServerSession(authOptions);
// if (session) redirect("/chat");

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Navigation */}
      <nav className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-6 w-6 text-primary" />
          <span className="text-xl font-bold tracking-tight">LetsChat</span>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="ghost" asChild>
            <Link href="/login">Sign In</Link>
          </Button>
          <Button asChild>
            <Link href="/register">Get Started</Link>
          </Button>
        </div>
      </nav>

      {/* Hero Section */}
      <main className="flex-1 flex items-center justify-center px-6 py-20">
        <div className="max-w-3xl text-center">
          <div className="flex justify-center mb-6">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
              <MessageCircle className="h-9 w-9 text-primary" />
            </div>
          </div>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight mb-4">
            Messaging made{" "}
            <span className="text-primary">simple</span>
          </h1>

          <p className="text-muted-foreground text-lg max-w-xl mx-auto mb-8 leading-relaxed">
            Connect with friends and colleagues instantly.
            Real-time messaging that&apos;s fast, secure, and easy to use.
          </p>

          <div className="flex items-center justify-center gap-4">
            <Button size="lg" asChild>
              <Link href="/register">
                Start Chatting
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
          </div>

          {/* User Location Map */}
          <div className="mt-20">
            <div className="flex items-center justify-center gap-2 mb-4">
              <MapPin className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-semibold tracking-tight">
                Our community across India
              </h2>
            </div>
            <p className="text-sm text-muted-foreground mb-6">
              See where people are chatting from
            </p>
            <UserLocationMap />
          </div>

          {/* Feature cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-20">
            <div className="flex flex-col items-center p-6 rounded-xl border bg-card">
              <Zap className="h-8 w-8 text-primary mb-3" />
              <h3 className="font-semibold mb-1">Real-time</h3>
              <p className="text-sm text-muted-foreground">
                Instant message delivery powered by WebSockets
              </p>
            </div>
            <div className="flex flex-col items-center p-6 rounded-xl border bg-card">
              <Shield className="h-8 w-8 text-primary mb-3" />
              <h3 className="font-semibold mb-1">Secure</h3>
              <p className="text-sm text-muted-foreground">
                Your conversations stay private and protected
              </p>
            </div>
            <div className="flex flex-col items-center p-6 rounded-xl border bg-card">
              <Users className="h-8 w-8 text-primary mb-3" />
              <h3 className="font-semibold mb-1">Groups</h3>
              <p className="text-sm text-muted-foreground">
                Create group chats with friends and teams
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
