package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/ses"

	"github.com/micahwalter/newsletter-lambdas/internal/dynamo"
	evts "github.com/micahwalter/newsletter-lambdas/internal/events"
	"github.com/micahwalter/newsletter-lambdas/internal/secrets"
	"github.com/micahwalter/newsletter-lambdas/internal/token"
)

const testSecret = "test-secret"

// fakeAWS stands in for DynamoDB, SES and Secrets Manager. The real SDK clients
// talk to it over HTTP, so these tests cover the requests we actually make and
// can never reach AWS.
type fakeAWS struct {
	t  *testing.T
	mu sync.Mutex

	subscribers map[string]string // email -> status
	records     map[string]string // email -> status in newsletter_sends
	claims      map[string]string // email -> claim ID in newsletter_sends
	delivered   map[string]int    // email -> emails SES accepted
	batches     []int             // recipients in each SES call
	links       map[string]string // email -> unsubscribe link
	htmlBody    string

	pageSize      int                                         // query page size, 0 = all
	recipientFail map[string]string                           // email -> SES per-recipient status
	sesResponse   func(call int) (status int, accept bool)    // whole-call failures
	failWrite     func(status string) bool                    // newsletter_sends write failures
	afterWrite    func(email, status string) (loseReply bool) // runs once a record is saved
	subscriberOps int
}

func newFakeAWS(t *testing.T) *fakeAWS {
	f := &fakeAWS{
		t:             t,
		subscribers:   map[string]string{},
		records:       map[string]string{},
		claims:        map[string]string{},
		delivered:     map[string]int{},
		links:         map[string]string{},
		recipientFail: map[string]string{},
	}
	server := httptest.NewServer(f)
	t.Cleanup(server.Close)

	cfg := aws.Config{
		Region:       "us-east-1",
		BaseEndpoint: aws.String(server.URL),
		Credentials: aws.CredentialsProviderFunc(func(context.Context) (aws.Credentials, error) {
			return aws.Credentials{AccessKeyID: "test", SecretAccessKey: "test"}, nil
		}),
	}
	subscribersDB = dynamo.NewClient(cfg, "subscribers")
	sendsDB = dynamo.NewSendsClient(cfg, "sends")
	sesClient = ses.NewFromConfig(cfg)
	secClient = secrets.NewClient(cfg, "secret")
	senderEmail = "sender@example.com"
	siteURL = "https://example.com"
	return f
}

func (f *fakeAWS) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	body, _ := io.ReadAll(r.Body)
	target := r.Header.Get("X-Amz-Target")
	if target == "" {
		f.serveSES(w, string(body))
		return
	}
	var in map[string]any
	if err := json.Unmarshal(body, &in); err != nil {
		f.t.Errorf("bad request body: %v", err)
	}
	switch target[strings.LastIndex(target, ".")+1:] {
	case "GetSecretValue":
		writeJSON(w, 200, map[string]any{"SecretString": `{"current":"` + testSecret + `"}`})
	case "Query":
		f.query(w, in)
	case "PutItem":
		f.put(w, in)
	default:
		f.t.Errorf("unexpected AWS call %s", target)
		w.WriteHeader(400)
	}
}

func (f *fakeAWS) query(w http.ResponseWriter, in map[string]any) {
	f.subscriberOps++
	if in["IndexName"] != "StatusIndex" || in["KeyConditionExpression"] != "#st = :status" {
		f.t.Errorf("unexpected query: %v", in)
	}
	want := attr(in, "ExpressionAttributeValues", ":status")
	var emails []string
	for i := 0; i < len(f.subscribers); i++ {
		email := addr(i)
		if f.subscribers[email] == want {
			emails = append(emails, email)
		}
	}
	start := 0
	if in["ExclusiveStartKey"] != nil {
		after := attr(in, "ExclusiveStartKey", "email")
		for i, email := range emails {
			if email == after {
				start = i + 1
			}
		}
	}
	emails = emails[start:]
	out := map[string]any{}
	if f.pageSize > 0 && len(emails) > f.pageSize {
		emails = emails[:f.pageSize]
		out["LastEvaluatedKey"] = map[string]any{"email": s(emails[len(emails)-1])}
	}
	items := []any{}
	for _, email := range emails {
		items = append(items, map[string]any{"email": s(email), "status": s(want)})
	}
	out["Items"] = items
	writeJSON(w, 200, out)
}

func (f *fakeAWS) put(w http.ResponseWriter, in map[string]any) {
	if in["TableName"] != "sends" {
		f.t.Errorf("unexpected write to %v", in["TableName"])
	}
	item, _ := in["Item"].(map[string]any)
	if want := map[string]any{"N": "7"}; !reflect.DeepEqual(item["emailId"], want) {
		f.t.Errorf("record saved with emailId %v, want %v", item["emailId"], want)
	}
	email, status := attr(in, "Item", "email"), attr(in, "Item", "status")
	if f.failWrite != nil && f.failWrite(status) {
		writeJSON(w, 400, map[string]any{"__type": "ValidationException"})
		return
	}
	current, exists := f.records[email]
	switch in["ConditionExpression"] {
	case nil:
	case "attribute_not_exists(email) OR #st = :failed":
		if exists && current != attr(in, "ExpressionAttributeValues", ":failed") {
			out := map[string]any{"__type": "ConditionalCheckFailedException"}
			if in["ReturnValuesOnConditionCheckFailure"] == "ALL_OLD" {
				out["Item"] = map[string]any{"emailId": item["emailId"], "email": s(email), "status": s(current), "claimId": s(f.claims[email])}
			}
			writeJSON(w, 400, out)
			return
		}
	case "claimId = :claim":
		if f.claims[email] != attr(in, "ExpressionAttributeValues", ":claim") {
			writeJSON(w, 400, map[string]any{"__type": "ConditionalCheckFailedException"})
			return
		}
	default:
		f.t.Errorf("fake does not support condition %q", in["ConditionExpression"])
	}
	f.records[email] = status
	f.claims[email] = attr(in, "Item", "claimId")
	if f.afterWrite != nil && f.afterWrite(email, status) {
		conn, _, err := w.(http.Hijacker).Hijack()
		if err != nil {
			f.t.Error(err)
			return
		}
		conn.Close()
		return
	}
	writeJSON(w, 200, map[string]any{})
}

func (f *fakeAWS) serveSES(w http.ResponseWriter, body string) {
	form, _ := url.ParseQuery(body)
	action := form.Get("Action")
	if action == "CreateTemplate" || action == "UpdateTemplate" {
		f.htmlBody = form.Get("Template.HtmlPart")
		fmt.Fprintf(w, "<%[1]sResponse><%[1]sResult/></%[1]sResponse>", action)
		return
	}
	if action != "SendBulkTemplatedEmail" {
		f.t.Errorf("unexpected SES action %q", action)
	}
	var emails []string
	for i := 1; ; i++ {
		prefix := fmt.Sprintf("Destinations.member.%d.", i)
		email := form.Get(prefix + "Destination.ToAddresses.member.1")
		if email == "" {
			break
		}
		emails = append(emails, email)
		var data map[string]string
		if err := json.Unmarshal([]byte(form.Get(prefix+"ReplacementTemplateData")), &data); err != nil {
			f.t.Errorf("bad template data: %v", err)
		}
		f.links[email] = data["unsubscribe_link"]
	}
	f.batches = append(f.batches, len(emails))
	status, accept := 200, true
	if f.sesResponse != nil {
		status, accept = f.sesResponse(len(f.batches))
	}
	var members strings.Builder
	for _, email := range emails {
		result := "Success"
		if failure := f.recipientFail[email]; failure != "" {
			result = failure
		} else if accept {
			f.delivered[email]++
		}
		fmt.Fprintf(&members, "<member><Status>%s</Status></member>", result)
	}
	if status != 200 {
		w.WriteHeader(status)
		fmt.Fprint(w, "<ErrorResponse><Error><Code>TestError</Code><Message>test</Message></Error></ErrorResponse>")
		return
	}
	fmt.Fprintf(w, "<SendBulkTemplatedEmailResponse><SendBulkTemplatedEmailResult><Status>%s</Status></SendBulkTemplatedEmailResult></SendBulkTemplatedEmailResponse>", members.String())
}

func (f *fakeAWS) addActive(n int) {
	for range n {
		f.subscribers[addr(len(f.subscribers))] = dynamo.StatusActive
	}
}

// assertEachGotOne checks that every ACTIVE subscriber, and nobody else, got one email.
func (f *fakeAWS) assertEachGotOne() {
	f.t.Helper()
	want := map[string]int{}
	for email, status := range f.subscribers {
		if status == dynamo.StatusActive {
			want[email] = 1
		}
	}
	if !reflect.DeepEqual(f.delivered, want) {
		f.t.Errorf("delivered = %v\nwant %v", f.delivered, want)
	}
}

func addr(i int) string { return fmt.Sprintf("reader%d@example.com", i) }

func s(v string) map[string]any { return map[string]any{"S": v} }

func attr(in map[string]any, field, name string) string {
	fields, _ := in[field].(map[string]any)
	value, _ := fields[name].(map[string]any)
	str, _ := value["S"].(string)
	return str
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/x-amz-json-1.0")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

// send delivers one NewsletterSendRequested message and reports whether SQS would retry it.
func send(t *testing.T, testEmail string) (retry bool) {
	t.Helper()
	detail, _ := json.Marshal(evts.NewsletterSendRequestedDetail{
		EmailID: 7, Slug: "issue", Title: "Issue", HTMLBody: "<p>Hi</p>", TextBody: "Hi", TestEmail: testEmail,
	})
	body, _ := json.Marshal(eventEnvelope{DetailType: evts.DetailTypeNewsletterSendRequested, Detail: detail})
	res, err := handler(context.Background(), events.SQSEvent{
		Records: []events.SQSMessage{{MessageId: "m", Body: string(body)}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return len(res.BatchItemFailures) > 0
}

func TestSendsOnceToEveryActiveSubscriber(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(120)
	f.pageSize = 45
	if send(t, "") {
		t.Error("send should succeed")
	}
	f.assertEachGotOne()
	if want := []int{50, 50, 20}; !reflect.DeepEqual(f.batches, want) {
		t.Errorf("batches = %v, want %v", f.batches, want)
	}
}

func TestSkipsPendingAndUnsubscribed(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(3)
	f.subscribers[addr(3)] = dynamo.StatusUnsubscribed
	f.subscribers[addr(4)] = dynamo.StatusPending
	send(t, "")
	f.assertEachGotOne()
}

func TestSkipsReaderWhoUnsubscribesBeforeRetry(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(51)
	f.sesResponse = func(call int) (int, bool) {
		if call == 2 {
			return 400, false
		}
		return 200, true
	}
	if !send(t, "") {
		t.Fatal("rejected batch should be retried")
	}
	f.subscribers[addr(50)] = dynamo.StatusUnsubscribed
	send(t, "")
	f.assertEachGotOne()
}

func TestSendingAgainDoesNotDuplicate(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(3)
	send(t, "")
	send(t, "")
	f.assertEachGotOne()
}

func TestSimultaneousSendsDoNotDuplicate(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(120)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() { send(t, "") })
	}
	wg.Wait()
	f.assertEachGotOne()
}

func TestRetriesBatchThatSESRejected(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(60)
	f.sesResponse = func(call int) (int, bool) {
		if call == 2 {
			return 400, false
		}
		return 200, true
	}
	if !send(t, "") {
		t.Error("rejected batch should be retried")
	}
	if send(t, "") {
		t.Error("retry should succeed")
	}
	f.assertEachGotOne()
}

// SES may have sent the batch before failing, so it must not be sent again.
func TestDoesNotResendWhenSESOutcomeIsUnknown(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(60)
	f.sesResponse = func(call int) (int, bool) {
		if call == 1 {
			return 500, true
		}
		return 200, true
	}
	if !send(t, "") {
		t.Error("unknown outcome should be reported as a failure")
	}
	if !send(t, "") {
		t.Error("unconfirmed readers should keep failing, so the message reaches the DLQ alarm")
	}
	f.assertEachGotOne()
}

func TestDoesNotDuplicateWhenRecordingFails(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(3)
	f.failWrite = func(status string) bool { return status == dynamo.SendStatusSent }
	if !send(t, "") {
		t.Error("an unsaved result should be reported as a failure")
	}
	send(t, "")
	f.assertEachGotOne()
}

// The SDK repeats a write when the reply is lost, so a claim can meet itself.
func TestClaimSurvivesLostReply(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(1)
	lost := false
	f.afterWrite = func(_, status string) bool {
		lose := status == dynamo.SendStatusSending && !lost
		lost = lost || lose
		return lose
	}
	if send(t, "") {
		t.Error("send should succeed")
	}
	f.assertEachGotOne()
}

// A repeated FAILED write must not undo a newer run that has sent the email.
func TestLateFailureDoesNotOverwriteNewerSend(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(1)
	f.recipientFail[addr(0)] = "AccountThrottled"
	replaced := false
	f.afterWrite = func(email, status string) bool {
		if status != dynamo.SendStatusFailed || replaced {
			return false
		}
		replaced = true
		f.records[email], f.claims[email] = dynamo.SendStatusSent, "newer-run"
		return true
	}
	send(t, "")
	if got := f.records[addr(0)]; got != dynamo.SendStatusSent {
		t.Errorf("record = %q, want SENT", got)
	}
}

func TestUnknownSESStatusIsNotResent(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(2)
	f.recipientFail[addr(0)] = "SomethingNew"
	if !send(t, "") {
		t.Error("unknown outcome should be reported as a failure")
	}
	if got := f.records[addr(0)]; got != dynamo.SendStatusSending {
		t.Errorf("record = %q, want SENDING", got)
	}
}

func TestDoesNotSendWithoutARecord(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(3)
	f.failWrite = func(string) bool { return true }
	if !send(t, "") {
		t.Error("should be retried")
	}
	if len(f.delivered) != 0 {
		t.Errorf("sent without a record: %v", f.delivered)
	}
	f.failWrite = nil
	send(t, "")
	f.assertEachGotOne()
}

func TestRecipientFailureIsRecordedAndCanBeResent(t *testing.T) {
	for _, status := range []string{"Failed", "MessageRejected", "AccountThrottled", "TransientFailure"} {
		t.Run(status, func(t *testing.T) {
			f := newFakeAWS(t)
			f.addActive(2)
			f.recipientFail[addr(0)] = status
			send(t, "")
			if got := f.records[addr(0)]; got != dynamo.SendStatusFailed {
				t.Errorf("record = %q, want FAILED", got)
			}
			delete(f.recipientFail, addr(0))
			send(t, "")
			f.assertEachGotOne()
		})
	}
}

func TestTestSendOnlyReachesTestAddress(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(3)
	send(t, "me@example.com")
	if want := map[string]int{"me@example.com": 1}; !reflect.DeepEqual(f.delivered, want) {
		t.Errorf("delivered = %v, want %v", f.delivered, want)
	}
	if f.subscriberOps != 0 || len(f.records) != 0 {
		t.Error("a test send must not read subscribers or write records")
	}
}

func TestEveryEmailHasAWorkingUnsubscribeLink(t *testing.T) {
	f := newFakeAWS(t)
	f.addActive(2)
	send(t, "")
	if !strings.Contains(f.htmlBody, "{{unsubscribe_link}}") {
		t.Error("template has no unsubscribe link")
	}
	for i := range 2 {
		_, tok, _ := strings.Cut(f.links[addr(i)], "?token=")
		if email, err := token.Verify(tok, testSecret, ""); err != nil || email != addr(i) {
			t.Errorf("link for %s resolves to %q, %v", addr(i), email, err)
		}
	}
}
