# Set up a long-lived OpenShift token for GitHub Actions

This guide creates a service account, grants it deployment permissions in one OpenShift project, and stores its long-lived token as a GitHub Actions repository secret.

> Prefer GitHub Actions OIDC/workload identity federation when your OpenShift environment supports it. A long-lived service-account token is a persistent bearer credential: anyone who obtains it can act with the service account's permissions.

## Prerequisites

- `oc` is installed and authenticated as an account allowed to create service accounts, Secrets, and RoleBindings in the target project. The permission checks below also require permission to impersonate service accounts.
- `gh` is installed and authenticated with permission to manage Actions secrets in the target GitHub repository.
- Decide the target OpenShift project and GitHub repository.

In the commands below, replace `YOUR_PROJECT`, `YOUR_ORG`, and `YOUR_REPO` with the actual project and repository names. The examples use the service account `github-actions-deployer` and secret `github-actions-deployer-token`.

Confirm the active cluster and project before making changes:

```sh
oc whoami
oc whoami --show-server
oc project -q
```

If needed, select the target project:

```sh
oc project YOUR_PROJECT
```

## Create the service account and project permissions

Create a dedicated account:

```sh
oc create serviceaccount github-actions-deployer -n YOUR_PROJECT
```

Grant only the permissions the workflow needs. For a general deployment workflow, a project-scoped RoleBinding to the built-in `edit` role is a common starting point:

```sh
oc create rolebinding github-actions-deployer-edit \
  --clusterrole=edit \
  --serviceaccount=YOUR_PROJECT:github-actions-deployer \
  -n YOUR_PROJECT
```

`edit` is broad within the project and may allow access to sensitive project resources. Review the role's permissions and use a narrower role if possible. Do not grant a cluster-wide role for a project-local deployment.

Check that the account can perform the operations your workflow requires. For example:

```sh
oc auth can-i create deployments.apps \
  --as=system:serviceaccount:YOUR_PROJECT:github-actions-deployer \
  -n YOUR_PROJECT
oc auth can-i patch deployments.apps \
  --as=system:serviceaccount:YOUR_PROJECT:github-actions-deployer \
  -n YOUR_PROJECT
```

If the workflow also builds images or updates other resource types, check those permissions too.

## Create a long-lived token Secret

Create a Secret of type `kubernetes.io/service-account-token` and annotate it with the service-account name. The cluster's service-account-token controller will populate its token data:

```sh
oc create -f - -n YOUR_PROJECT <<'EOF'
apiVersion: v1
kind: Secret
metadata:
  name: github-actions-deployer-token
  annotations:
    kubernetes.io/service-account.name: github-actions-deployer
type: kubernetes.io/service-account-token
EOF
```

The controller may take a short time to populate the Secret. Check for token presence without printing the credential:

```sh
oc get secret github-actions-deployer-token \
  -n YOUR_PROJECT \
  -o go-template='type={{.type}} token={{if .data.token}}populated{{else}}pending{{end}}{{"\n"}}'
```

Repeat the check until it reports `token=populated`. Do not use `oc get secret -o yaml` or otherwise print the Secret's data into logs or chat.

## Add GitHub Actions secrets

Get the API server URL and add these repository Actions secrets:

- `OPENSHIFT_SERVER`: output of `oc whoami --show-server`
- `OPENSHIFT_PROJECT`: `YOUR_PROJECT`
- `OPENSHIFT_TOKEN`: the service-account token

Stream the token directly from the OpenShift Secret to GitHub CLI so it is not printed in the terminal:

```sh
oc extract secret/github-actions-deployer-token \
  -n YOUR_PROJECT --keys=token --to=- \
  | gh secret set OPENSHIFT_TOKEN --repo YOUR_ORG/YOUR_REPO
```

The workflow can then authenticate and select the project:

```sh
oc login --server="$OPENSHIFT_SERVER" --token="$OPENSHIFT_TOKEN"
oc project "$OPENSHIFT_PROJECT"
```

Do not echo the token, add it to source control, or expose it in workflow logs. Restrict who can manage or run workflows that access the repository secret.

## Rotate or revoke the credential

To rotate, create a replacement token Secret with a new name but the same service-account annotation. Wait until it is populated, stream it to the existing `OPENSHIFT_TOKEN` GitHub secret, verify deployments work, and then delete the old Secret:

```sh
oc delete secret OLD_TOKEN_SECRET -n YOUR_PROJECT
```

To revoke without replacement, delete the token Secret. Remove the RoleBinding as well if the service account should no longer have deployment permissions:

```sh
oc delete secret github-actions-deployer-token -n YOUR_PROJECT
oc delete rolebinding github-actions-deployer-edit -n YOUR_PROJECT
```

`oc create token` is intended for time-limited tokens; use the annotated Secret procedure above when a persistent token is explicitly required.
