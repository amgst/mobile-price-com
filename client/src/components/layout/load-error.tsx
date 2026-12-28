import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Button } from "@/components/ui/button";

// True when the address really doesn't exist, as opposed to the server or the
// connection failing. queryClient puts the status at the start of the message.
export function isNotFoundError(error: Error | null): boolean {
  return !!error && error.message.startsWith("404:");
}

// Shown when data couldn't be loaded. Saying "not found" here would be wrong,
// and Google treats a working address with that text as a soft 404.
export function LoadError() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">This page couldn't load</h1>
        <p className="text-gray-600 mb-6">Something went wrong on our side. Please try again in a few minutes.</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </main>
      <Footer />
    </div>
  );
}
