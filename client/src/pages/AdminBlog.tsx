import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2, Sparkles, FileText, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/queryClient';
import { ProtectedAdmin } from '@/components/admin/protected-admin';
import type { BlogPost } from '@shared/schema';

function AdminBlog() {
  const queryClient = useQueryClient();

  const { data: posts, isLoading } = useQuery<BlogPost[]>({
    queryKey: ['/api/blog'],
  });

  const generateMutation = useMutation<BlogPost, Error, void>({
    mutationFn: async () => {
      const response = await apiRequest('/api/admin/blog/generate', { method: 'POST' });
      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/blog'] });
    },
  });

  const deleteMutation = useMutation<void, Error, string>({
    mutationFn: async (id: string) => {
      await apiRequest(`/api/admin/blog/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/blog'] });
    },
  });

  const lastPost = posts?.[0];

  return (
    <ProtectedAdmin>
      <div className="container mx-auto py-8 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Blog Management</h1>
          <p className="text-muted-foreground">
            A new post is generated automatically every day via Vercel Cron. Trigger one manually below.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading status...</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div className="text-center p-4 bg-muted rounded-lg">
                  <div className="text-2xl font-bold text-blue-600">{posts?.length ?? 0}</div>
                  <div className="text-sm text-muted-foreground">Total Posts</div>
                </div>
                <div className="text-center p-4 bg-muted rounded-lg">
                  <div className="text-sm font-medium">Last Published</div>
                  <div className="text-xs text-muted-foreground">
                    {lastPost?.publishedAt ? new Date(lastPost.publishedAt).toLocaleString() : 'None yet'}
                  </div>
                </div>
              </div>
            )}
            <div className="text-xs text-muted-foreground mt-3">Daily automatic run: 06:00 UTC</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5" />
              Generate Post Now
            </CardTitle>
            <CardDescription>
              Manually trigger topic selection, article writing, image generation, and publishing.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending}
              className="w-full"
            >
              {generateMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Generate Post Now
            </Button>
            {generateMutation.isError && (
              <Alert className="border-red-500">
                <AlertDescription>{generateMutation.error.message}</AlertDescription>
              </Alert>
            )}
            {generateMutation.isSuccess && (
              <Alert className="border-green-500">
                <AlertDescription>Published: "{generateMutation.data.title}"</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Posts</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading posts...</span>
              </div>
            ) : posts && posts.length > 0 ? (
              <div className="space-y-2">
                {posts.map((post) => (
                  <div
                    key={post.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{post.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {post.publishedAt ? new Date(post.publishedAt).toLocaleString() : ''}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteMutation.mutate(post.id)}
                      disabled={deleteMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">No posts yet.</div>
            )}
          </CardContent>
        </Card>
      </div>
    </ProtectedAdmin>
  );
}

export default AdminBlog;
