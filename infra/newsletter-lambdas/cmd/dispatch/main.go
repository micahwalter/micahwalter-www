// newsletter-dispatch-fn processes NewsletterSendRequested events from SQS.
//
// Normal send:
//  1. Creates/updates an SES template with the rendered HTML and text body
//  2. Queries all ACTIVE subscribers from DynamoDB (paginated)
//  3. Generates a signed 90-day unsubscribe token per subscriber
//  4. Claims each subscriber in newsletter_sends, skipping any already claimed or sent
//  5. Sends via SES SendBulkTemplatedEmail in batches of 50
//  6. Records SENT/FAILED results in newsletter_sends
//
// Test send (detail.TestEmail != ""):
//  1. Creates/updates the SES template as normal
//  2. Sends to the single test address only
//  3. Skips all DynamoDB subscriber queries and newsletter_sends writes
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"slices"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/retry"
	awshttp "github.com/aws/aws-sdk-go-v2/aws/transport/http"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/ses"
	sestypes "github.com/aws/aws-sdk-go-v2/service/ses/types"

	"github.com/micahwalter/newsletter-lambdas/internal/dynamo"
	evts "github.com/micahwalter/newsletter-lambdas/internal/events"
	"github.com/micahwalter/newsletter-lambdas/internal/secrets"
	"github.com/micahwalter/newsletter-lambdas/internal/token"
)

const (
	sesBatchSize    = 50
	unsubscribeTTL  = 90 * 24 * time.Hour
)

var (
	subscribersDB          *dynamo.Client
	sendsDB                *dynamo.SendsClient
	sesClient              *ses.Client
	secClient              *secrets.Client
	senderEmail            string
	siteURL                string
	configurationSetName   string
)

func init() {
	cfg, err := config.LoadDefaultConfig(context.Background())
	if err != nil {
		slog.Error("dispatch: failed to load AWS config", "err", err)
		os.Exit(1)
	}
	subscribersDB = dynamo.NewClient(cfg, os.Getenv("SUBSCRIBERS_TABLE"))
	sendsDB = dynamo.NewSendsClient(cfg, os.Getenv("SENDS_TABLE"))
	sesClient = ses.NewFromConfig(cfg)
	secClient = secrets.NewClient(cfg, os.Getenv("HMAC_SECRET_ARN"))
	senderEmail = os.Getenv("SES_FROM_ADDRESS")
	siteURL = os.Getenv("SITE_URL")
	configurationSetName = os.Getenv("CONFIGURATION_SET_NAME")
}

// eventEnvelope is the EventBridge event structure as delivered via SQS.
type eventEnvelope struct {
	DetailType string          `json:"detail-type"`
	Detail     json.RawMessage `json:"detail"`
}

func handler(ctx context.Context, sqsEvent events.SQSEvent) (events.SQSEventResponse, error) {
	var failures []events.SQSBatchItemFailure

	for _, record := range sqsEvent.Records {
		if err := processRecord(ctx, record); err != nil {
			slog.Error("dispatch: failed to process SQS record",
				"messageId", record.MessageId, "err", err)
			failures = append(failures, events.SQSBatchItemFailure{
				ItemIdentifier: record.MessageId,
			})
		}
	}

	return events.SQSEventResponse{BatchItemFailures: failures}, nil
}

func processRecord(ctx context.Context, record events.SQSMessage) error {
	var envelope eventEnvelope
	if err := json.Unmarshal([]byte(record.Body), &envelope); err != nil {
		return fmt.Errorf("unmarshal envelope: %w", err)
	}

	if envelope.DetailType != evts.DetailTypeNewsletterSendRequested {
		slog.Warn("dispatch: unexpected detail-type, skipping", "detail-type", envelope.DetailType)
		return nil
	}

	var detail evts.NewsletterSendRequestedDetail
	if err := json.Unmarshal(envelope.Detail, &detail); err != nil {
		return fmt.Errorf("unmarshal NewsletterSendRequested: %w", err)
	}

	return dispatch(ctx, detail)
}

func dispatch(ctx context.Context, detail evts.NewsletterSendRequestedDetail) error {
	logger := slog.With("emailId", detail.EmailID, "slug", detail.Slug)
	logger.Info("dispatch: starting send", "title", detail.Title)

	// Fetch HMAC secret (cached after cold start)
	keys, err := secClient.Keys(ctx)
	if err != nil {
		return fmt.Errorf("dispatch: fetch HMAC secret: %w", err)
	}

	// Create/update SES template for this campaign
	templateName := fmt.Sprintf("newsletter-campaign-%d", detail.EmailID)
	if err := upsertTemplate(ctx, templateName, detail.Title, detail.HTMLBody, detail.TextBody); err != nil {
		return fmt.Errorf("dispatch: upsert SES template: %w", err)
	}
	logger.Info("dispatch: SES template ready", "template", templateName)

	// Test send: deliver to a single address and skip all subscriber/sends logic.
	if detail.TestEmail != "" {
		return dispatchTest(ctx, detail, templateName, keys.Current)
	}

	// Query all ACTIVE subscribers
	subscribers, err := subscribersDB.QueryActiveSubscribers(ctx)
	if err != nil {
		return fmt.Errorf("dispatch: query active subscribers: %w", err)
	}
	logger.Info("dispatch: active subscribers queried", "count", len(subscribers))

	var sent, skipped, failed, unconfirmed, errored int
	var batch []sestypes.BulkEmailDestination
	var claims []*dynamo.SendRecord // one per batch entry

	finish := func(rec *dynamo.SendRecord, status, reason string) {
		rec.Status, rec.FailureReason = status, reason
		if status == dynamo.SendStatusSent {
			rec.SentAt = time.Now().UTC().Format(time.RFC3339)
		}
		// If this fails the record stays SENDING, which still prevents a resend.
		if err := sendsDB.FinishSend(ctx, rec); err != nil {
			slog.Error("dispatch: failed to write send record", "email", rec.Email, "status", status, "err", err)
			errored++
		}
	}

	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		results, err := sendBatch(ctx, templateName, batch)
		if err != nil {
			// Release the claims only when SES definitely refused the batch.
			// Otherwise it may have been sent, so leave the records as SENDING.
			if rejectedBySES(err) {
				for _, claim := range claims {
					finish(claim, dynamo.SendStatusFailed, "batch rejected by SES")
				}
			}
			return err
		}
		if len(results) != len(batch) {
			return fmt.Errorf("SES returned %d results for %d recipients", len(results), len(batch))
		}
		for i, claim := range claims {
			status := results[i].Status
			switch {
			case status == sestypes.BulkEmailStatusSuccess:
				finish(claim, dynamo.SendStatusSent, "")
				sent++
			case slices.Contains(status.Values(), status):
				finish(claim, dynamo.SendStatusFailed,
					fmt.Sprintf("%s: %s", status, aws.ToString(results[i].Error)))
				failed++
			default:
				// Not a status we know, so it doesn't prove the email wasn't sent.
				slog.Error("dispatch: unknown SES status", "email", claim.Email, "status", status)
				unconfirmed++
			}
		}
		batch, claims = batch[:0], claims[:0]
		return nil
	}

	for _, sub := range subscribers {
		unsubToken, err := token.Sign(sub.Email, unsubscribeTTL, keys.Current)
		if err != nil {
			slog.Error("dispatch: failed to sign token", "email", sub.Email, "err", err)
			errored++
			continue
		}

		// Claim before sending, so no other run can email this person too.
		rec, claimed, err := sendsDB.ClaimSend(ctx, detail.EmailID, sub.Email)
		if err != nil {
			slog.Error("dispatch: failed to claim send", "email", sub.Email, "err", err)
			errored++
			continue
		}
		if !claimed {
			if rec.Status == dynamo.SendStatusSending {
				unconfirmed++
			} else {
				skipped++
			}
			continue
		}

		templateData, _ := json.Marshal(map[string]string{
			"name":                nameOrFallback(sub.Name),
			"unsubscribe_link":    fmt.Sprintf("%s/newsletter/unsubscribe?token=%s", siteURL, unsubToken),
			"view_in_browser_url": detail.ViewInBrowserURL,
		})

		claims = append(claims, rec)
		batch = append(batch, sestypes.BulkEmailDestination{
			Destination: &sestypes.Destination{
				ToAddresses: []string{sub.Email},
			},
			ReplacementTemplateData: aws.String(string(templateData)),
		})

		if len(batch) == sesBatchSize {
			if err := flush(); err != nil {
				return fmt.Errorf("dispatch: flush batch: %w", err)
			}
		}
	}

	// Flush remainder
	if err := flush(); err != nil {
		return fmt.Errorf("dispatch: flush final batch: %w", err)
	}

	logger.Info("dispatch: send complete",
		"sent", sent,
		"skipped", skipped,
		"failed", failed,
		"unconfirmed", unconfirmed,
		"errored", errored,
		"total", len(subscribers),
	)

	// Fail the message so SQS retries it. Another run's claims will have settled
	// by then. If they haven't, the message ends up in the dead-letter queue.
	if unconfirmed > 0 || errored > 0 {
		return fmt.Errorf("dispatch: incomplete: %d unconfirmed, %d errored", unconfirmed, errored)
	}
	return nil
}

// rejectedBySES reports whether SES answered with a client error, meaning that
// nothing was sent. A server error or lost connection proves nothing.
func rejectedBySES(err error) bool {
	var response *awshttp.ResponseError
	return errors.As(err, &response) &&
		response.HTTPStatusCode() >= 400 && response.HTTPStatusCode() < 500
}

// dispatchTest sends to a single test address without touching subscriber or send records.
func dispatchTest(ctx context.Context, detail evts.NewsletterSendRequestedDetail, templateName, hmacSecret string) error {
	logger := slog.With("emailId", detail.EmailID, "slug", detail.Slug, "testEmail", detail.TestEmail)

	unsubToken, err := token.Sign(detail.TestEmail, unsubscribeTTL, hmacSecret)
	if err != nil {
		return fmt.Errorf("dispatchTest: sign token: %w", err)
	}

	templateData, _ := json.Marshal(map[string]string{
		"name":                "there",
		"unsubscribe_link":    fmt.Sprintf("%s/newsletter/unsubscribe?token=%s", siteURL, unsubToken),
		"view_in_browser_url": detail.ViewInBrowserURL,
	})

	batch := []sestypes.BulkEmailDestination{
		{
			Destination:             &sestypes.Destination{ToAddresses: []string{detail.TestEmail}},
			ReplacementTemplateData: aws.String(string(templateData)),
		},
	}

	if _, err := sendBatch(ctx, templateName, batch); err != nil {
		return fmt.Errorf("dispatchTest: send: %w", err)
	}

	logger.Info("dispatch: test send complete")
	return nil
}

// emailFooterHTML is appended to every campaign's HTML body.
// SES substitutes {{unsubscribe_link}} and {{view_in_browser_url}} per-recipient.
const emailFooterHTML = `
<hr style="margin:40px 0;border:none;border-top:1px solid #e0e0e0;">
<p style="font-size:12px;color:#888888;text-align:center;line-height:1.6;">
  You're receiving this because you subscribed at micahwalter.com.<br>
  <a href="{{unsubscribe_link}}" style="color:#888888;">Unsubscribe</a>
  &nbsp;&middot;&nbsp;
  <a href="{{view_in_browser_url}}" style="color:#888888;">View in browser</a>
</p>`

// emailFooterText is appended to every campaign's plain-text body.
const emailFooterText = `

---
You're receiving this because you subscribed at micahwalter.com.
Unsubscribe: {{unsubscribe_link}}
View in browser: {{view_in_browser_url}}`

// upsertTemplate creates or replaces the SES template for a campaign.
// The unsubscribe and view-in-browser footers are appended here so that
// SES can substitute the per-recipient {{unsubscribe_link}} and
// {{view_in_browser_url}} placeholders at send time.
func upsertTemplate(ctx context.Context, name, subject, htmlBody, textBody string) error {
	tmpl := &sestypes.Template{
		TemplateName: aws.String(name),
		SubjectPart:  aws.String(subject),
		HtmlPart:     aws.String(htmlBody + emailFooterHTML),
		TextPart:     aws.String(textBody + emailFooterText),
	}

	// Try create first; if it already exists, update instead.
	_, err := sesClient.CreateTemplate(ctx, &ses.CreateTemplateInput{Template: tmpl})
	if err != nil {
		// UpdateTemplate if already exists
		_, updateErr := sesClient.UpdateTemplate(ctx, &ses.UpdateTemplateInput{Template: tmpl})
		if updateErr != nil {
			return fmt.Errorf("upsertTemplate: %w", updateErr)
		}
	}
	return nil
}

// sendBatch sends a single batch of up to 50 destinations.
func sendBatch(ctx context.Context, templateName string, batch []sestypes.BulkEmailDestination) ([]sestypes.BulkEmailDestinationStatus, error) {
	input := &ses.SendBulkTemplatedEmailInput{
		Source:              aws.String(senderEmail),
		Template:            aws.String(templateName),
		DefaultTemplateData: aws.String(`{"name":"there","unsubscribe_link":"","view_in_browser_url":""}`),
		Destinations:        batch,
	}
	if configurationSetName != "" {
		input.ConfigurationSetName = aws.String(configurationSetName)
		input.DefaultTags = []sestypes.MessageTag{
			{Name: aws.String("messageType"), Value: aws.String("newsletter")},
		}
	}

	// By default the SDK also retries server errors and dropped connections, which
	// can send the batch twice. Retry only when SES says it throttled the request.
	out, err := sesClient.SendBulkTemplatedEmail(ctx, input, func(o *ses.Options) {
		o.Retryer = retry.NewStandard(func(so *retry.StandardOptions) {
			so.Retryables = []retry.IsErrorRetryable{
				retry.RetryableErrorCode{Codes: retry.DefaultThrottleErrorCodes},
			}
		})
	})
	if err != nil {
		return nil, fmt.Errorf("sendBatch: %w", err)
	}
	return out.Status, nil
}

func nameOrFallback(name string) string {
	if name == "" {
		return "there"
	}
	return name
}

func main() {
	lambda.Start(handler)
}
