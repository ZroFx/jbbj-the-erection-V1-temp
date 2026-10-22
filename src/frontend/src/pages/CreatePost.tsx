import { PostForm } from "@/components/post/PostForm";
import { AdminGate } from "@/components/shared/AdminGate";
import { SubPage, SubPageHeading } from "@/components/shared/SubPage";

export default function CreatePostPage() {
  return (
    <SubPage ocid="create_post">
      <SubPageHeading eyebrow={<span>New post</span>} title="Create a post" />
      <AdminGate ocid="create_post">
        <PostForm />
      </AdminGate>
    </SubPage>
  );
}
