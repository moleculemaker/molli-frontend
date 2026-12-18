import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { Subject, of, throwError } from 'rxjs';

import { NgHcaptchaService } from 'ng-hcaptcha';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ChipModule } from 'primeng/chip';
import { DialogModule } from 'primeng/dialog';
import { FileUploadModule } from 'primeng/fileupload';
import { InputTextModule } from 'primeng/inputtext';
import { MessagesModule } from 'primeng/messages';
import { PanelModule } from 'primeng/panel';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';

import { FilesService, JobsService, JobType } from 'src/app/api/mmli-backend/v1';
import { BytesPipe } from 'src/app/pipes/bytes.pipe';
import { BackendService, ExampleKey } from 'src/app/services/backend.service';
import { TrackingService } from 'src/app/services/tracking.service';
import { UserInfo, UserInfoService } from 'src/app/services/user-info.service';
import { StructureFileUploadComponent } from '../structure-file-upload/structure-file-upload.component';
import { ConfigurationComponent } from './configuration.component';

describe('ConfigurationComponent', () => {
  let component: ConfigurationComponent;
  let fixture: ComponentFixture<ConfigurationComponent>;
  let filesApiSpy: jasmine.SpyObj<FilesService>;
  let jobsApiSpy: jasmine.SpyObj<JobsService>;
  let backendServiceSpy: jasmine.SpyObj<BackendService>;
  let userInfoSubject: Subject<UserInfo | undefined>;
  let httpTestingController: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    filesApiSpy = jasmine.createSpyObj<FilesService>('FilesService', ['uploadFileBucketNameUploadPost']);
    jobsApiSpy = jasmine.createSpyObj<JobsService>('JobsService', ['createJobJobTypeJobsPost']);
    backendServiceSpy = jasmine.createSpyObj<BackendService>('BackendService', [
      'getExampleJobPostResponse',
      'addEmail',
      'removeEmail',
    ]);
    backendServiceSpy.getExampleJobPostResponse.and.returnValue(
      of({ jobId: ExampleKey.EXAMPLE1, url: '', status: 'completed', created_at: '' })
    );
    backendServiceSpy.addEmail.and.returnValue(of({ status: 'ok' } as any));
    backendServiceSpy.removeEmail.and.returnValue(of({ status: 'ok' } as any));
    userInfoSubject = new Subject<UserInfo | undefined>();

    await TestBed.configureTestingModule({
      imports: [
        FormsModule,
        HttpClientTestingModule,
        NoopAnimationsModule,
        RouterTestingModule,
        ButtonModule,
        CheckboxModule,
        ChipModule,
        DialogModule,
        FileUploadModule,
        InputTextModule,
        MessagesModule,
        PanelModule,
        SelectButtonModule,
        TableModule,
        TooltipModule,
      ],
      declarations: [ConfigurationComponent, StructureFileUploadComponent, BytesPipe],
      providers: [
        { provide: FilesService, useValue: filesApiSpy },
        { provide: JobsService, useValue: jobsApiSpy },
        { provide: BackendService, useValue: backendServiceSpy },
        { provide: UserInfoService, useValue: { userInfo: userInfoSubject } },
        { provide: TrackingService, useValue: jasmine.createSpyObj('TrackingService', ['trackUploadData']) },
        { provide: NgHcaptchaService, useValue: jasmine.createSpyObj('NgHcaptchaService', ['verify']) },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ConfigurationComponent);
    component = fixture.componentInstance;
    httpTestingController = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('should create with idle file rows', () => {
    expect(component).toBeTruthy();
    expect(component.fileUploadArray.length).toBe(2);
    expect(component.fileUploadArray[0].status).toBe('idle');
    expect(component.hasAnyFileBeenUploaded()).toBeFalse();
    expect(component.isSubmitDisabled()).toBeTrue();
  });

  it('should serialize concurrent uploads so both files share one minted jobId', () => {
    const firstResponse$ = new Subject<any>();
    const secondResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(firstResponse$, secondResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    const subsFile = new File(['subs'], 'subs.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    component.onUploadedFile(subsFile, component.fileUploadArray[1]);

    expect(component.pendingUploads).toBe(2);
    expect(component.fileUploadArray[0].status).toBe('processing');
    expect(component.fileUploadArray[1].status).toBe('processing');
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(1);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, coresFile, undefined);

    firstResponse$.next({ jobID: 'job-123' });
    firstResponse$.complete();

    expect(component.jobId).toBe('job-123');
    expect(component.fileUploadArray[0].status).toBe('success');
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(2);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, subsFile, 'job-123');

    secondResponse$.next({ jobID: 'job-123' });
    secondResponse$.complete();

    expect(component.pendingUploads).toBe(0);
    expect(component.fileUploadArray[1].status).toBe('success');
    expect(component.isSubmitDisabled()).toBeFalse();
  });

  it('should allow concurrent second upload to recover if first upload fails', () => {
    const firstResponse$ = new Subject<any>();
    const secondResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(firstResponse$, secondResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    const subsFile = new File(['subs'], 'subs.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    component.onUploadedFile(subsFile, component.fileUploadArray[1]);

    firstResponse$.error(new Error('first failed'));

    expect(component.fileUploadArray[0].uploadedFile).toBeNull();
    expect(component.fileUploadArray[0].status).toBe('error');
    expect(component.hasBackendError).toBeTrue();
    expect(component.jobFailedMessages[0].detail).toContain('cores.cdxml');

    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(2);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, subsFile, undefined);

    secondResponse$.next({ jobID: 'job-456' });
    secondResponse$.complete();

    expect(component.jobId).toBe('job-456');
    expect(component.fileUploadArray[1].status).toBe('success');
    expect(component.fileUploadArray[1].uploadedFile).toBe(subsFile);
  });

  it('should treat 200 upload response without jobID as an error', () => {
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(of({} as any));
    const coresFile = new File(['cores'], 'cores.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);

    expect(component.jobId).toBe('');
    expect(component.fileUploadArray[0].uploadedFile).toBeNull();
    expect(component.fileUploadArray[0].status).toBe('error');
    expect(component.hasBackendError).toBeTrue();
  });

  it('should cancel in-flight upload and reset jobId when all files are removed', () => {
    const firstResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(firstResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    expect(component.pendingUploads).toBe(1);
    expect(firstResponse$.observed).toBeTrue();

    component.removeFile(component.fileUploadArray[0]);

    expect(firstResponse$.observed).toBeFalse();
    expect(component.pendingUploads).toBe(0);
    expect(component.fileUploadArray[0].uploadedFile).toBeNull();
    expect(component.fileUploadArray[0].status).toBe('idle');
    expect(component.jobId).toBe('');
  });

  it('should allow example mode submission even when disableCopyPaste is true', () => {
    component.disableCopyPaste = true;
    component.selectedInputMethod = 'use_example';
    expect(component.isSubmitDisabled()).toBeFalse();

    component.selectedInputMethod = 'copy_and_paste';
    expect(component.isSubmitDisabled()).toBeTrue();
  });

  it('should extract FastAPI string and array detail messages on job submission error', () => {
    component.handleJobSubmissionError({ error: { detail: 'Job already exists' } });
    expect(component.jobFailedMessages[0].detail).toContain('Job already exists');

    component.handleJobSubmissionError({ error: { detail: [{ msg: 'field required' }] } });
    expect(component.jobFailedMessages[0].detail).toContain('field required');
  });

  it('should prevent double submission while job creation request is in flight', () => {
    const createJob$ = new Subject<any>();
    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(createJob$);

    component.jobId = 'job-789';
    component.fileUploadArray[0].uploadedFile = new File(['c'], 'cores.cdxml');
    component.fileUploadArray[1].uploadedFile = new File(['s'], 'subs.cdxml');

    component.submitData();
    expect(component.isSubmitting).toBeTrue();
    expect(component.isSubmitDisabled()).toBeTrue();

    component.submitData();
    expect(jobsApiSpy.createJobJobTypeJobsPost).toHaveBeenCalledTimes(1);

    createJob$.error({ error: { detail: 'boom' } });
    expect(component.isSubmitting).toBeFalse();
    expect(component.needsFreshJobIdOnRetry).toBeTrue();
    expect(component.jobFailedMessages[0].detail).toContain('boom');
  });

  it('should reject duplicate filename across core and substituent rows', () => {
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(of({ jobID: 'job-111' } as any));
    const coresFile = new File(['cores'], 'same.cdxml');
    const subsFile = new File(['subs'], 'same.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    component.onUploadedFile(subsFile, component.fileUploadArray[1]);

    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(1);
    expect(component.fileUploadArray[1].status).toBe('error');
    expect(component.fileUploadArray[1].uploadedFile).toBeNull();
    expect(component.hasBackendError).toBeTrue();
    expect(component.jobFailedMessages[0].detail).toContain('same.cdxml');
  });

  it('should let queued second upload recover cleanly if minting first upload is removed', () => {
    const firstResponse$ = new Subject<any>();
    const secondResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(firstResponse$, secondResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    const subsFile = new File(['subs'], 'subs.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    component.onUploadedFile(subsFile, component.fileUploadArray[1]);

    component.removeFile(component.fileUploadArray[0]);

    expect(component.pendingUploads).toBe(1);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(2);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, subsFile, undefined);

    secondResponse$.next({ jobID: 'job-recovered' });
    secondResponse$.complete();

    expect(component.pendingUploads).toBe(0);
    expect(component.jobId).toBe('job-recovered');
    expect(component.fileUploadArray[1].status).toBe('success');
  });

  it('should preserve sibling row errors when removing one row and treat mismatched jobID as error', () => {
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(
      throwError(() => ({ error: { detail: 'bad cores' } })),
      throwError(() => ({ error: { detail: 'bad subs' } }))
    );

    component.onUploadedFile(new File(['c'], 'cores.cdxml'), component.fileUploadArray[0]);
    component.onUploadedFile(new File(['s'], 'subs.cdxml'), component.fileUploadArray[1]);

    expect(component.jobFailedMessages.length).toBe(2);
    component.removeFile(component.fileUploadArray[0]);
    expect(component.hasBackendError).toBeTrue();
    expect(component.jobFailedMessages.length).toBe(1);
    expect(component.jobFailedMessages[0].detail).toContain('subs.cdxml');

    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(
      of({ jobID: 'job-a' } as any),
      of({ jobID: 'job-b' } as any)
    );
    component.onUploadedFile(new File(['c'], 'cores.cdxml'), component.fileUploadArray[0]);
    component.onUploadedFile(new File(['s'], 'subs.cdxml'), component.fileUploadArray[1]);
    expect(component.fileUploadArray[1].status).toBe('error');
  });

  it('should re-upload both files on retry after createJob failure and navigate on success', () => {
    const navigateSpy = spyOn(router, 'navigate');
    const coresFile = new File(['c'], 'cores.cdxml');
    const subsFile = new File(['s'], 'subs.cdxml');

    component.jobId = 'job-old';
    component.fileUploadArray[0].uploadedFile = coresFile;
    component.fileUploadArray[1].uploadedFile = subsFile;
    component.userEmail = ' user@example.com ';

    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(
      throwError(() => ({ error: { detail: 'temporary failure' } }))
    );
    component.submitData();
    expect(component.needsFreshJobIdOnRetry).toBeTrue();

    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(
      of({ jobID: 'job-new' } as any),
      of({ jobID: 'job-new' } as any)
    );
    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(of({ job_id: 'job-new' } as any));

    component.submitData();

    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(2);
    expect(filesApiSpy.uploadFileBucketNameUploadPost.calls.argsFor(0)).toEqual([JobType.Molli, coresFile, undefined]);
    expect(filesApiSpy.uploadFileBucketNameUploadPost.calls.argsFor(1)).toEqual([JobType.Molli, subsFile, 'job-new']);
    expect(jobsApiSpy.createJobJobTypeJobsPost).toHaveBeenCalledWith(JobType.Molli, {
      job_id: 'job-new',
      run_id: '',
      job_info: JSON.stringify({ CORES_FILE_NAME: 'cores.cdxml', SUBS_FILE_NAME: 'subs.cdxml' }),
      email: 'user@example.com',
    });
    expect(component.needsFreshJobIdOnRetry).toBeFalse();
    expect(navigateSpy).toHaveBeenCalledWith(['/results', 'job-new']);
  });

  it('should navigate on use_example and guard invalid email subscription', () => {
    const navigateSpy = spyOn(router, 'navigate');
    component.disableCopyPaste = true;
    component.selectedInputMethod = 'use_example';
    component.submitData();
    expect(navigateSpy).toHaveBeenCalledWith(['/results', ExampleKey.EXAMPLE1]);

    component.userEmail = 'not-an-email';
    component.subscribeToEmail = true;
    component.subscribeMailingList();
    expect(component.subscribeToEmail).toBeFalse();
    expect(backendServiceSpy.addEmail).not.toHaveBeenCalled();

    component.userEmail = 'valid@example.com';
    component.subscribeToEmail = true;
    component.subscribeMailingList();
    expect(backendServiceSpy.addEmail).toHaveBeenCalledWith('valid@example.com');
  });

  it('should keep submit enabled and retryable when cores re-upload fails after createJob failure', () => {
    const coresFile = new File(['c'], 'cores.cdxml');
    const subsFile = new File(['s'], 'subs.cdxml');

    component.jobId = 'job-old';
    component.fileUploadArray[0].uploadedFile = coresFile;
    component.fileUploadArray[0].status = 'success';
    component.fileUploadArray[1].uploadedFile = subsFile;
    component.fileUploadArray[1].status = 'success';

    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(
      throwError(() => ({ error: { detail: 'create failed' } }))
    );
    component.submitData();
    expect(component.needsFreshJobIdOnRetry).toBeTrue();

    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(
      throwError(() => ({ error: { detail: 'upload unavailable' } }))
    );
    component.submitData();
    fixture.detectChanges();

    const submitButton: HTMLButtonElement | null = fixture.nativeElement.querySelector('div.buttons button');
    expect(component.isSubmitting).toBeFalse();
    expect(component.needsFreshJobIdOnRetry).toBeTrue();
    expect(component.isSubmitDisabled()).toBeFalse();
    expect(submitButton?.disabled).toBeFalse();

    const navigateSpy = spyOn(router, 'navigate');
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(
      of({ jobID: 'job-retry-ok' } as any),
      of({ jobID: 'job-retry-ok' } as any)
    );
    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(of({ job_id: 'job-retry-ok' } as any));
    component.submitData();
    expect(navigateSpy).toHaveBeenCalledWith(['/results', 'job-retry-ok']);
  });

  it('should retain needsFreshJobIdOnRetry until all rows are removed', () => {
    const coresFile = new File(['c'], 'cores.cdxml');
    const subsFile = new File(['s'], 'subs.cdxml');

    component.jobId = 'job-old';
    component.fileUploadArray[0].uploadedFile = coresFile;
    component.fileUploadArray[1].uploadedFile = subsFile;
    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(
      throwError(() => ({ error: { detail: 'create failed' } }))
    );
    component.submitData();
    expect(component.needsFreshJobIdOnRetry).toBeTrue();

    component.removeFile(component.fileUploadArray[1]);
    expect(component.needsFreshJobIdOnRetry).toBeTrue();

    component.removeFile(component.fileUploadArray[0]);
    expect(component.needsFreshJobIdOnRetry).toBeFalse();
    expect(component.jobId).toBe('');
  });

  it('should not start queued second upload when destroyed during first upload', () => {
    const firstResponse$ = new Subject<any>();
    const secondResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(firstResponse$, secondResponse$);

    component.onUploadedFile(new File(['c'], 'cores.cdxml'), component.fileUploadArray[0]);
    component.onUploadedFile(new File(['s'], 'subs.cdxml'), component.fileUploadArray[1]);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(1);

    component.ngOnDestroy();
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(1);
    expect(firstResponse$.observed).toBeFalse();
  });

  it('should hide row upload error banner when switching to use_example mode', () => {
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(
      throwError(() => ({ error: { detail: 'bad file' } }))
    );
    component.onUploadedFile(new File(['c'], 'cores.cdxml'), component.fileUploadArray[0]);
    expect(component.hasBackendError).toBeTrue();

    component.selectedInputMethod = 'use_example';
    component.onInputMethodChange();
    expect(component.hasBackendError).toBeFalse();

    component.selectedInputMethod = 'copy_and_paste';
    component.onInputMethodChange();
    expect(component.hasBackendError).toBeTrue();
  });
});
